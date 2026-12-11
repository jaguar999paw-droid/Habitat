const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers'); // isolated data dir + unreachable ML_URL
const app = require('../backend/server');
const {
  synthesizeJournal,
  highVoltageLines,
  buildDuality,
  pireStage,
  detectContradictions,
} = require('../engine/journalSynthesizer');
const hookbookStore = require('../engine/hookbookStore');

let server, base;
test.before(async () => { await new Promise(r => { server = app.listen(0, '127.0.0.1', r); }); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const entry = (over = {}) => ({
  text: 'I am not what you named me. I will rise from the mtaa with nguvu.',
  emotions: ['defiance'],
  promptIdx: 0,
  timestamp: Date.now(),
  metadata: {},
  ...over,
});

test('journalSynthesizer: duality separates what I claim from what I refuse', () => {
  const d = buildDuality([
    { text: 'I am not what you named me.', promptIdx: 0 },
    { text: 'I will become the one who rises.', promptIdx: 1 },
  ]);
  assert.match(d.whatNot, /not what you named me/i);
  assert.match(d.what, /will become/i);
  assert.ok(d.axis);
});

test('journalSynthesizer: language mix detects Sheng without rewriting the text', () => {
  const text = 'Manze mtaa ilikuwa noma lakini sai ni safi.';
  const syn = synthesizeJournal([entry({ text, emotions: ['hope'] })]);
  assert.equal(syn.languageMix.sheng, true);
  assert.equal(syn.languageMix.kiswahili, true);
  assert.equal(text, 'Manze mtaa ilikuwa noma lakini sai ni safi.');
});

test('journalSynthesizer: PIRE stage is driven by temporal profile', () => {
  assert.equal(pireStage({ past: 0.6, present: 0.2, future: 0.2 }, ''), 'Past');
  assert.equal(pireStage({ past: 0.2, present: 0.6, future: 0.2 }, ''), 'Intermediate');
  assert.equal(pireStage({ past: 0.1, present: 0.2, future: 0.7 }, 'I rise and heal'), 'Emergence');
  assert.equal(pireStage({ past: 0.1, present: 0.2, future: 0.7 }, 'I wait'), 'Resolution');
});

test('journalSynthesizer: contradictions detect strength vs fragility', () => {
  const found = detectContradictions('I am strong but I feel fragile and broken.');
  assert.equal(found.length, 1);
  assert.equal(found[0].type, 'contradiction');
});

test('journalSynthesizer: high-voltage lines are capped at 5 and always scored', () => {
  const entries = Array.from({ length: 9 }, (_, i) => entry({
    text: `I will rise again number ${i}! Why do they call me weak?`,
    emotions: ['rage', 'hope'],
  }));
  const lines = highVoltageLines(entries);
  assert.ok(lines.length >= 3 && lines.length <= 5);
  assert.ok(lines.every(l => l.score > 0 && l.text && Array.isArray(l.reasons)));
  for (let i = 1; i < lines.length; i++) assert.ok(lines[i - 1].score >= lines[i].score);
});

test('POST /api/journal/synthesize returns an empty shape when there is nothing to read', async () => {
  const j = await (await post('/api/journal/synthesize', {})).json();
  assert.deepEqual(j.cockpitPrefill, {});
  assert.deepEqual(j.contradictions, []);
  assert.equal(j.entryCount, undefined);
});

test('POST /api/journal/entries persists breadcrumbs; GET returns them', async () => {
  const breadcrumbs = [
    { at: 1000, words: 3, emotions: ['rage'], offset: 12 },
    { at: 31000, words: 40, emotions: ['rage', 'hope'], offset: 190 },
  ];
  const res = await post('/api/journal/entries', entry({
    text: 'Manze mtaa ilikuwa noma lakini sai ni safi.',
    breadcrumbs,
  }));
  assert.equal(res.status, 200);
  const created = await res.json();
  assert.ok(created.entryId);
  assert.deepEqual(created.metadata.breadcrumbs, breadcrumbs);
  assert.equal(created.metadata.languageDetected, 'sheng+en');

  const list = await (await fetch(`${base}/api/journal/entries?limit=10`)).json();
  const got = list.entries.find(e => e.entryId === created.entryId);
  assert.ok(got);
  assert.equal(got.metadata.breadcrumbs.length, 2);
});

test('POST /api/journal/synthesize accepts client entries and enriches the payload', async () => {
  const payload = [
    entry({ text: 'Who are you NOT? I am not the fear they planted in me.', emotions: ['defiance'], promptIdx: 0 }),
    entry({ text: 'I will rise, I will become, I choose the light.', emotions: ['hope'], promptIdx: 1, timestamp: Date.now() + 1 }),
  ];
  const res = await post('/api/journal/synthesize', { entries: payload });
  assert.equal(res.status, 200);
  const j = await res.json();

  assert.equal(j.archetype, 'The Defiant');
  assert.equal(j.entryCount, 2);
  assert.ok(j.duality.whatNot);
  assert.ok(j.pireStage);
  assert.ok(j.highVoltageLines.length >= 1 && j.highVoltageLines.length <= 5);
  assert.ok(j.cockpitPrefill.duality);
  assert.ok(Array.isArray(j.breadcrumbs));

  // High-voltage lines are pushed into the Hook Book (deduped).
  const book = hookbookStore.getStore();
  assert.ok(book.hooks.some(h =>
    h.origin === 'journal' && payload.some(p => p.text.includes(h.text))
  ));
});

test('POST /api/journal/synthesize still accepts the legacy raw text path', async () => {
  const res = await post('/api/journal/synthesize', {
    text: 'I am not what they said. I will rise anyway, manze mtaa noma.',
    emotions: ['defiance'],
  });
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.method, 'rule-based');
  assert.ok(j.entryCount >= 1);
  assert.ok(j.emotionalTruth || j.cockpitPrefill.emotionalTruth);
});
