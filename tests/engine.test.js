const test = require('node:test');
const assert = require('node:assert/strict');
const { ANSWERS, mockAnthropic, jsonResponse, sseResponse } = require('./helpers');

const { runAnalysis } = require('../engine/pipeline');
const { planStructure, SECTION_BLUEPRINTS } = require('../engine/structurePlanner');
const { buildSectionPrompt } = require('../ai/promptBuilder');
const { buildIdentityFrameBlock, deepMerge, DEFAULT_IDENTITY_CONFIG } = require('../engine/identityConfig');
const { generateSection, streamClaudeTokens, normalizeSection } = require('../ai/generator');

test('every planned section carries a blueprint key', async () => {
  const r = await runAnalysis({ answers: ANSWERS });
  assert.ok(r.structure.sections.length >= 5);
  for (const s of r.structure.sections) assert.ok(SECTION_BLUEPRINTS[s.key], `missing/unknown key on ${s.goal}`);
});

test('6-angle identity frame reaches the prompt for mapped sections', async () => {
  const r = await runAnalysis({ answers: ANSWERS, overrides: { identityConfig: { controls: { contradiction: { decisiveness: 10 } } } } });
  const memory = r.structure.sections.find(s => s.key === 'verse_memory');
  assert.ok(memory, 'expected a verse_memory section');
  const { userPrompt } = buildSectionPrompt(memory, r.persona, r.message, r.style, []);
  assert.match(userPrompt, /IDENTITY FRAME/);
  assert.match(userPrompt, /PAST-WHO/);
  assert.match(userPrompt, /does not know who they are/);          // decisiveness 10 -> high contradiction
});

test('partial identityConfig keeps defaults (deep merge, not shallow)', () => {
  const block = buildIdentityFrameBlock({ past: { alternative: { enabled: true } } }, 'verse_memory');
  assert.match(block, /Who I genuinely was/, 'past.actual default must survive a past.alternative override');
  assert.equal(deepMerge(DEFAULT_IDENTITY_CONFIG, { past: { actual: { weight: 0.1 } } }).past.actual.enabled, true);
});

test('emotion weighting is applied (vulnerability -> bridge_surrender, double hook on intense+high energy)', () => {
  const persona = { dominantConflict: 'identity_rejection', archetype: 'The Defiant', tone: 't', perspective: 'first', energy: 'high',
    languageMix: 'English', energyValue: 85, traits: [], emotions: [{ emotion: 'vulnerability', intensity: 0.9 }, { emotion: 'anger', intensity: 0.5 }] };
  const keys = planStructure(persona, { coreMessage: 'x' }).sections.map(s => s.key);
  assert.ok(keys.includes('bridge_surrender'));
  const firstHook = keys.indexOf('hook_declaration');
  assert.equal(keys[firstHook + 1], 'hook_declaration', 'double hook expected');
});

test('persona exposes emotions and numeric energy', async () => {
  const { persona } = await runAnalysis({ answers: ANSWERS });
  assert.ok(Array.isArray(persona.emotions) && persona.emotions.length > 0);
  assert.equal(typeof persona.energyValue, 'number');
});

test('cockpit energy override drives flow style, not just a number', async () => {
  const low  = await runAnalysis({ answers: ANSWERS, overrides: { energyValue: 10 } });
  const high = await runAnalysis({ answers: ANSWERS, overrides: { energyValue: 95 } });
  assert.equal(low.persona.energy, 'low');   assert.match(low.style.flowStyle, /slow/);
  assert.equal(high.persona.energy, 'high'); assert.match(high.style.flowStyle, /fast/);
});

test('alter ego (by id) modifies craft AND appears once in the prompt', async () => {
  const r = await runAnalysis({ answers: ANSWERS, overrides: { identityConfig: { activeAlterEgo: 'the_trickster' } } });
  assert.equal(r.style.craftConfig.humorType, 'sarcasm');
  assert.equal(r.message.identityConfig.activeAlterEgo.name, 'The Trickster');
  const { userPrompt } = buildSectionPrompt(r.structure.sections[1], r.persona, r.message, r.style, []);
  assert.equal((userPrompt.match(/ALTER EGO ACTIVE/g) || []).length, 1);
  assert.doesNotMatch(userPrompt, /ACTIVE ALTER EGO:/, 'identity frame must not duplicate the alter ego');
});

test("alter ego 'none' is a no-op", async () => {
  const r = await runAnalysis({ answers: ANSWERS, overrides: { identityConfig: { activeAlterEgo: 'none' } } });
  assert.equal(r.message.identityConfig.activeAlterEgo, null);
});

test('buildSectionPrompt accepts positional AND object-style calls', async () => {
  const r = await runAnalysis({ answers: ANSWERS });
  const s = r.structure.sections[0];
  const a = buildSectionPrompt(s, r.persona, r.message, r.style, []);
  const b = buildSectionPrompt({ section: s, persona: r.persona, message: r.message, style: r.style, previousSections: [] });
  assert.equal(a.userPrompt, b.userPrompt);
});

test('analysis rejects empty answers with a 400-class error', async () => {
  await assert.rejects(runAnalysis({ answers: {} }), e => e.status === 400);
});

test('generateSection returns the canonical shape (content + lyrics alias)', async () => {
  const r = await runAnalysis({ answers: ANSWERS });
  const m = mockAnthropic(() => jsonResponse(200, { content: [{ text: ' line one\nline two ' }] }));
  try {
    const out = await generateSection({ section: r.structure.sections[0], persona: r.persona, message: r.message, style: r.style, apiKey: 'test-key' });
    assert.equal(out.content, 'line one\nline two'); assert.equal(out.lyrics, out.content); assert.equal(out.source, 'api');
    assert.equal(out.key, r.structure.sections[0].key);
  } finally { m.restore(); }
});

test('transient API failures (529, 429) are retried, permanent ones are not', async () => {
  const r = await runAnalysis({ answers: ANSWERS });
  const args = { section: r.structure.sections[0], persona: r.persona, message: r.message, style: r.style, apiKey: 'test-key' };

  let m = mockAnthropic(n => n < 3 ? jsonResponse(n === 1 ? 529 : 429, { error: { type: 'overloaded_error', message: 'busy' } }) : jsonResponse(200, { content: [{ text: 'ok' }] }));
  try { assert.equal((await generateSection(args)).content, 'ok'); assert.equal(m.calls.length, 3); } finally { m.restore(); }

  m = mockAnthropic(() => jsonResponse(401, { error: { type: 'authentication_error', message: 'invalid x-api-key' } }));
  try { await assert.rejects(generateSection(args), /Invalid API key/); assert.equal(m.calls.length, 1, 'auth errors must not be retried'); } finally { m.restore(); }
});

test('streaming parser reassembles tokens split across network chunks', async () => {
  const tokens = ['I was ', 'never ', 'what they ', 'said\n', 'I am'];
  const m = mockAnthropic(() => sseResponse(tokens, 13));
  try {
    let got = '';
    for await (const t of streamClaudeTokens('sys', 'user', 'k', undefined)) got += t;
    assert.equal(got, tokens.join(''));
  } finally { m.restore(); }
});

test('normalizeSection always yields both content and lyrics', () => {
  const s = normalizeSection({ type: 'verse', goal: 'g', index: 2, key: 'verse_memory' }, 'abc', 'fallback');
  assert.deepEqual([s.content, s.lyrics, s.source, s.key], ['abc', 'abc', 'fallback', 'verse_memory']);
});

// ── ML robustness (P1): warmup, truthful mlUsed, circuit breaker ─────────────
const { parseIdentity, _resetMlState } = require('../engine/identityParser');

test('ML warmup waits for /ml/health and truthful mlUsed reflects actual influence', async () => {
  _resetMlState();
  const real = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url); calls.push(u);
    if (u.endsWith('/ml/health')) return jsonResponse(200, { status: 'ok' });
    if (u.endsWith('/ml/analyze')) return jsonResponse(200, { confidence: 0.9, emotions: [{ emotion: 'joy', intensity: 0.9 }], conflicts: {}, traits: {} });
    return real(url, opts);
  };
  try {
    const r = await parseIdentity({ text: 'I rise and sing loud' });
    assert.equal(r.mlUsed, true);
    assert.equal(r.emotions[0].emotion, 'joy');
    assert.ok(calls.some(u => u.endsWith('/ml/health')), 'warmup checked /ml/health');
    // ML responded, high confidence, but empty payloads -> not truthful to claim ML drove output
    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.endsWith('/ml/health')) return jsonResponse(200, { status: 'ok' });
      if (u.endsWith('/ml/analyze')) return jsonResponse(200, { confidence: 0.9, emotions: [], conflicts: {}, traits: {} });
      return real(url, opts);
    };
    _resetMlState();
    const r2 = await parseIdentity({ text: 'I rise and sing loud' });
    assert.equal(r2.mlUsed, false, 'no ML field actually used');
  } finally { globalThis.fetch = real; _resetMlState(); }
});

test('ML circuit breaker opens after repeated failures and stops calling', async () => {
  _resetMlState();
  const real = globalThis.fetch; let mlCalls = 0;
  const mlBase = process.env.ML_URL || 'http://127.0.0.1:9';
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith(mlBase)) { mlCalls++; throw new Error('offline'); }
    return real(url, opts);
  };
  try {
    for (let i = 0; i < 5; i++) await parseIdentity({ text: 'x' });
    const afterBreaker = mlCalls;
    assert.ok(afterBreaker >= 3, `at least breaker-threshold attempts before opening, got ${afterBreaker}`);
    await parseIdentity({ text: 'x' });
    assert.equal(mlCalls, afterBreaker, 'breaker open -> no further ML attempts');
  } finally { globalThis.fetch = real; _resetMlState(); }
});

// ── Per-section fallback (P1): one bad section does not abort the song ───────
test('generateFullSong falls back per-section, keeps canonical shape, order preserved', async () => {
  const { generateFullSong } = require('../ai/generator');
  const r = await runAnalysis({ answers: ANSWERS });
  const failGoal = r.structure.sections[1].goal;
  const m = mockAnthropic((n, opts) => {
    const prompt = JSON.parse(opts.body).messages[0].content;
    if (prompt.includes(failGoal)) return jsonResponse(500, { error: { message: 'boom' } });
    return jsonResponse(200, { content: [{ text: 'generated line' }] });
  });
  try {
    const sections = await generateFullSong({ structure: r.structure, persona: r.persona, message: r.message, style: r.style, apiKey: 'test-key' });
    assert.equal(sections.length, r.structure.sections.length);
    assert.equal(sections[1].source, 'fallback', 'failed section -> template fallback');
    assert.notEqual(sections[0].source, 'fallback');
    for (const s of sections) { assert.ok(s.content); assert.equal(s.lyrics, s.content); assert.ok(s.key); }
  } finally { m.restore(); }
});

// ── P2-14 quality loop ───────────────────────────────────────────────────────
const { applyQualityLoop } = require('../engine/qualityLoop');

test('applyQualityLoop regenerates low-scoring sections once and keeps better version', async () => {
  const sections = [
    { key: 'a', type: 'verse', content: 'good line', lyrics: 'good line' },
    { key: 'b', type: 'hook', content: 'weak', lyrics: 'weak' },
  ];
  const check = async (s) => ({ score: s.content.includes('strong') || s.content.includes('good') ? 90 : 30, scheme: ['A','A'] });
  const regenerate = async (s) => ({ ...s, content: 'strong ' + s.content, lyrics: 'strong ' + s.content });
  const { sections: out, quality } = await applyQualityLoop(sections, { check, regenerate, threshold: 60 });
  assert.equal(out[0].content, 'good line');            // already good, untouched
  assert.equal(quality[0].regenerated, false);
  assert.ok(out[1].content.startsWith('strong'), 'low-scoring section regenerated');
  assert.equal(quality[1].regenerated, true);
  assert.equal(out.length, 2);                          // order + count preserved
});

test('applyQualityLoop never breaks generation when check/regenerate fail', async () => {
  const sections = [{ key: 'x', type: 'verse', content: 'a', lyrics: 'a' }];
  const { sections: out } = await applyQualityLoop(sections, {
    check: async () => { throw new Error('ML offline'); },
    regenerate: async () => { throw new Error('API down'); },
  });
  assert.deepEqual(out, sections);
});
