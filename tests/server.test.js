const test = require('node:test');
const assert = require('node:assert/strict');
const { ANSWERS, mockAnthropic, sseResponse } = require('./helpers');
const app = require('../backend/server');

let server, base;
test.before(async () => { await new Promise(r => { server = app.listen(0, '127.0.0.1', r); }); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('GET /api/health works and reports ML offline without crashing', async () => {
  const j = await (await fetch(base + '/api/health')).json();
  assert.equal(j.status, 'ok'); assert.equal(j.mlService, 'unavailable');
});

test('POST /api/analyze: 400 on empty, 200 on valid', async () => {
  assert.equal((await post('/api/analyze', { answers: {} })).status, 400);
  const r = await post('/api/analyze', { answers: ANSWERS });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.structure.sections.every(s => s.key));
});

test('POST /api/generate (no key) returns fallback sections with content+lyrics', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const j = await (await post('/api/generate', { persona: a.persona, message: a.message, structure: a.structure, style: a.style })).json();
  assert.ok(j.sections.length > 0);
  for (const s of j.sections) { assert.ok(s.content); assert.equal(s.lyrics, s.content); }
});

test('POST /api/section/stream streams tokens then a done event (with key, mocked Anthropic)', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const m = mockAnthropic(() => sseResponse(['Line one\n', 'Line two'], 11));
  try {
    const res = await post('/api/section/stream', { section: a.structure.sections[0], persona: a.persona, message: a.message, style: a.style, apiKey: 'test-key' });
    const text = await res.text();
    const events = text.split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
    assert.equal(events.filter(e => e.token).map(e => e.token).join(''), 'Line one\nLine two');
    const done = events.find(e => e.done);
    assert.ok(done && done.section.content === 'Line one\nLine two' && done.section.lyrics === done.section.content);
    assert.equal(events.find(e => e.error), undefined);
    assert.match(m.calls[0].body.messages[0].content, /IDENTITY FRAME|SONG BRIEF/);
  } finally { m.restore(); }
});

test('POST /api/section/stream (no key) streams fallback and never throws', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const text = await (await post('/api/section/stream', { section: a.structure.sections[0], persona: a.persona, message: a.message, style: a.style })).text();
  assert.match(text, /"done":true/);
});

test('stream with a missing body reports an error event instead of crashing', async () => {
  const text = await (await post('/api/section/stream', {})).text();
  assert.match(text, /"error"/);
});

test('POST /api/delta rejects path-traversal session ids', async () => {
  for (const bad of ['../../etc/passwd', '1/../../x', 'abc']) assert.equal((await post('/api/delta', { currentParsed: {}, sessionId: bad })).status, 400);
  assert.equal((await post('/api/delta', { currentParsed: {}, sessionId: '123' })).status, 200);
});

test('save -> sessions round trip, atomic file present, no .tmp leftovers', async () => {
  const s = await (await post('/api/save', { metadata: { archetype: 'X' }, hello: 'world' })).json();
  assert.ok(s.success);
  const list = await (await fetch(base + '/api/sessions')).json();
  assert.ok(list.sessions.some(x => x.id === s.id));
  const fs = require('fs');
  assert.deepEqual(fs.readdirSync(process.env.HABITAT_DATA_DIR).filter(f => f.endsWith('.tmp')), []);
});

test('CORS: foreign origins are not allowed, local dev origin is', async () => {
  const bad  = await fetch(base + '/api/health', { headers: { Origin: 'https://evil.example' } });
  assert.notEqual(bad.status, 200);
  const good = await fetch(base + '/api/health', { headers: { Origin: 'http://localhost:3000' } });
  assert.equal(good.status, 200);
});

test('GET /api/identity/drift rejects path-traversal session ids', async () => {
  for (const bad of ['../../etc/passwd', '1/../../x', 'abc', '1;ls']) {
    const r = await fetch(base + '/api/identity/drift?sessionA=' + encodeURIComponent(bad));
    assert.equal(r.status, 400, `sessionA=${bad}`);
  }
  const r = await fetch(base + '/api/identity/drift?sessionA=123&sessionB=' + encodeURIComponent('../../x'));
  assert.equal(r.status, 400);
  // numeric ids are accepted (404 when no such session, not 400)
  assert.equal((await fetch(base + '/api/identity/drift?sessionA=123')).status, 404);
});

test('POST /api/debug/prompt returns assembled prompts per section, no API key', async () => {
  assert.equal((await post('/api/debug/prompt', { answers: {} })).status, 400);
  const r = await post('/api/debug/prompt', { answers: ANSWERS });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.sections.length >= 5);
  for (const s of j.sections) {
    assert.ok(s.key && s.systemPrompt && s.userPrompt, `missing prompt on ${s.key}`);
  }
  assert.match(j.sections.find(s => s.key === 'verse_memory').userPrompt, /IDENTITY FRAME/);
});


// ── AI/agent API keys must not block song generation ─────────────────────────
const { jsonResponse } = require('./helpers');

test('POST /api/generate: unknown "agent" provider + no key → keyless song, not blocked', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const r = await post('/api/generate', { persona: a.persona, message: a.message, structure: a.structure, style: a.style, provider: 'agent', qualityLoop: false });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.success && j.sections.length > 0 && j.song);
});

test('POST /api/generate: invalid keyed provider failure falls back to keyless song, not blocked', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const m = mockAnthropic(() => jsonResponse(401, { error: { message: 'invalid x-api-key', type: 'authentication_error' } }));
  try {
    const r = await post('/api/generate', { persona: a.persona, message: a.message, structure: a.structure, style: a.style, apiKey: 'bad-key', qualityLoop: false });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.ok(j.success && j.sections.length > 0 && j.song, 'keyed AI failure must not block song generation');
    for (const s of j.sections) { assert.ok(s.content); assert.equal(s.lyrics, s.content); }
  } finally { m.restore(); }
});

test('POST /api/section: keyed provider failure falls back to keyless section, not blocked', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const m = mockAnthropic(() => jsonResponse(401, { error: { message: 'invalid x-api-key', type: 'authentication_error' } }));
  try {
    const r = await post('/api/section', { section: a.structure.sections[0], persona: a.persona, message: a.message, style: a.style, apiKey: 'bad-key' });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.ok(j.success && j.section && j.section.content, 'keyed AI failure must not block section regeneration');
    assert.equal(j.section.source, 'fallback');
  } finally { m.restore(); }
});

test('POST /api/section/stream: keyed provider failure streams keyless fallback, no error event', async () => {
  const a = await (await post('/api/analyze', { answers: ANSWERS })).json();
  const m = mockAnthropic(() => jsonResponse(401, { error: { message: 'invalid x-api-key', type: 'authentication_error' } }));
  try {
    const text = await (await post('/api/section/stream', { section: a.structure.sections[0], persona: a.persona, message: a.message, style: a.style, apiKey: 'bad-key' })).text();
    const events = text.split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
    assert.ok(events.find(e => e.done), 'keyed AI failure must not block; keyless done streamed');
    assert.equal(events.find(e => e.error), undefined, 'no error event for keyed-AI failure');
  } finally { m.restore(); }
});
