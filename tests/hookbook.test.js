const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers'); // sets HABITAT_DATA_DIR + unreachable ML_URL
const app = require('../backend/server');
const store = require('../engine/hookbookStore');

let server, base;
test.before(async () => { await new Promise(r => { server = app.listen(0, '127.0.0.1', r); }); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const patch = (p, body) => fetch(base + p, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const del = (p) => fetch(base + p, { method: 'DELETE' });

test('store: normalizeHook fills canonical defaults from a legacy record', () => {
  const h = store.normalizeHook({
    id: 'hook_legacy_1',
    text: '  I am not what you named me  ',
    locked: true,
    sentence_type: 'declarative',
    temporal_stance: 'present',
    pronoun_type: 'I',
    confidence: 0.8,
  });
  assert.equal(h.text, 'I am not what you named me');
  assert.equal(h.status, 'locked');
  assert.equal(h.locked, true);
  assert.equal(h.features.sentence_type, 'declarative');
  assert.deepEqual(h.craft.languageMix, ['en']);
  assert.equal(h.prosody.syllables, null);
});

test('store: create -> update -> delete round-trip and dedup by text', () => {
  const first = store.createHook({ text: 'Store round trip line' });
  assert.equal(first.deduplicated, false);
  assert.equal(first.hook.status, 'spark');

  const again = store.createHook({ text: '  STORE round trip LINE ' });
  assert.equal(again.deduplicated, true);
  assert.equal(again.hook.id, first.hook.id);

  const updated = store.updateHook(first.hook.id, {
    status: 'forging',
    sectionRole: 'chorus',
    titleCandidate: true,
    prosody: { syllables: 6, meter: 'iambic trimeter' },
  });
  assert.equal(updated.status, 'forging');
  assert.equal(updated.sectionRole, 'chorus');
  assert.equal(updated.titleCandidate, true);
  assert.equal(updated.prosody.syllables, 6);
  assert.equal(updated.prosody.meter, 'iambic trimeter');

  assert.equal(store.deleteHook(first.hook.id), true);
  assert.equal(store.deleteHook(first.hook.id), false);
});

test('POST /api/hookbook/hooks: validates text and enriches with fallback when ML is offline', async () => {
  assert.equal((await post('/api/hookbook/hooks', {})).status, 400);
  assert.equal((await post('/api/hookbook/hooks', { text: '   ' })).status, 400);

  const text = 'We rise from the mtaa with fire in our chest';
  const r = await post('/api/hookbook/hooks', { text, origin: 'manual', sectionRole: 'chorus', status: 'spark' });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.success, true);
  assert.equal(j.hook.text, text);
  assert.equal(j.hook.sectionRole, 'chorus');
  assert.ok(j.hook.prosody.syllables > 0, 'fallback syllable count should be positive');
  assert.equal(j.hook.prosody.source, 'fallback');
  assert.ok(j.hook.craft.languageMix.includes('sheng'), 'mtaa should be detected as Sheng');

  // Duplicate text returns the same row.
  const dup = await (await post('/api/hookbook/hooks', { text: '  ' + text.toUpperCase() + '  ' })).json();
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.hook.id, j.hook.id);

  // Cleanup so later runs stay deterministic.
  assert.equal((await del(`/api/hookbook/hooks/${j.hook.id}`)).status, 200);
});

test('PATCH and DELETE /api/hookbook/hooks/:id return 404 for unknown ids', async () => {
  assert.equal((await patch('/api/hookbook/hooks/hook_missing', { status: 'forging' })).status, 404);
  assert.equal((await del('/api/hookbook/hooks/hook_missing')).status, 404);
});

test('PATCH updates craft controls; lock endpoint syncs status and locked', async () => {
  const created = await (await post('/api/hookbook/hooks', {
    text: 'A patchable hook for the contract test',
  })).json();
  const id = created.hook.id;

  const updated = await (await patch(`/api/hookbook/hooks/${id}`, {
    status: 'forging',
    titleCandidate: true,
    identity: { archetypeTag: 'The Defiant', momentum: 'build' },
  })).json();
  assert.equal(updated.hook.status, 'forging');
  assert.equal(updated.hook.titleCandidate, true);
  assert.equal(updated.hook.identity.archetypeTag, 'The Defiant');
  assert.equal(updated.hook.identity.momentum, 'build');

  const locked = await (await post(`/api/hookbook/hooks/${id}/lock`, { locked: true })).json();
  assert.equal(locked.hook.locked, true);
  assert.equal(locked.hook.status, 'locked');

  const unlocked = await (await post(`/api/hookbook/hooks/${id}/lock`, { locked: false })).json();
  assert.equal(unlocked.hook.locked, false);
  assert.notEqual(unlocked.hook.status, 'locked');

  const list = await (await fetch(base + '/api/hookbook/hooks')).json();
  assert.ok(list.hooks.some(h => h.id === id));
  assert.ok(list.total >= 1);

  assert.equal((await del(`/api/hookbook/hooks/${id}`)).status, 200);
});
