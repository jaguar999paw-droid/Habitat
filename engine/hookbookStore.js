'use strict';
/**
 * engine/hookbookStore.js
 * Persistent per-user hook book storage.
 *
 * Canonical schema v1 (see `.archive-docs/docs/HOOKBOOK_INTEGRATION.md`):
 *   id, text, origin, created_at, updated_at, status, sectionRole,
 *   titleCandidate, locked, prosody, craft, identity, features
 *
 * Legacy records are normalised on read, so old `hookbook.json` files keep
 * working. Writes are atomic.
 *
 * Stored at: ~/.habitat-sessions/hookbook.json
 */

const fs   = require('fs');
const path = require('path');
const os   = require('os');

const HOOKBOOK_FILE = path.join(process.env.HABITAT_DATA_DIR || path.join(os.homedir(), '.habitat-sessions'), 'hookbook.json');

const ORIGINS = ['journal', 'cypher', 'manual', 'generation'];
const STATUSES = ['spark', 'forging', 'locked'];
const SECTION_ROLES = ['chorus', 'pre-chorus', 'post-hook', 'opener'];
const MOMENTUM = ['build', 'peak', 'release'];

function nowIso() { return new Date().toISOString(); }

function emptyProsody() {
  return { syllables: null, stress: null, meter: null, rhymeScheme: null, bpmFeel: null, source: null };
}
function emptyCraft() {
  return { devices: {}, dictionLevel: null, languageMix: ['en'] };
}
function emptyIdentity() {
  return { archetypeTag: null, dualityAxis: null, momentum: null };
}

/**
 * Coerce any stored/legacy hook into the canonical shape.
 * Additive only: unknown fields are preserved.
 */
function normalizeHook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const prosody = { ...emptyProsody(), ...(raw.prosody || {}) };
  if (prosody.syllables == null && raw.syllable_count != null) prosody.syllables = raw.syllable_count;
  if (!prosody.stress && raw.stress_pattern) prosody.stress = raw.stress_pattern;
  if (!prosody.meter && raw.meter) prosody.meter = raw.meter;

  const craft = { ...emptyCraft(), ...(raw.craft || {}) };
  if ((!craft.devices || !Object.keys(craft.devices).length) && raw.devicesDetected) {
    craft.devices = raw.devicesDetected;
  }

  const identity = { ...emptyIdentity(), ...(raw.identity || {}) };
  if (!identity.archetypeTag && raw.archetypeTag) identity.archetypeTag = raw.archetypeTag;
  if (!identity.dualityAxis && raw.dualityAxis) identity.dualityAxis = raw.dualityAxis;
  if (!identity.momentum && raw.momentum) identity.momentum = raw.momentum;

  let status = STATUSES.includes(raw.status) ? raw.status : 'spark';
  // An explicit locked flag wins over a stale status (lock/unlock endpoint).
  if (typeof raw.locked === 'boolean') {
    if (raw.locked) status = 'locked';
    else if (status === 'locked') status = 'spark';
  }

  const features = {
    sentence_type:    raw.features?.sentence_type    ?? raw.sentence_type    ?? null,
    temporal_stance:  raw.features?.temporal_stance  ?? raw.temporal_stance  ?? null,
    pronoun_type:     raw.features?.pronoun_type     ?? raw.pronoun_type     ?? null,
    emotional_weight: raw.features?.emotional_weight ?? raw.emotional_weight ?? null,
    repetition_score: raw.features?.repetition_score ?? raw.repetition_score ?? null,
    word_count:       raw.features?.word_count       ?? raw.word_count       ?? null,
  };

  return {
    ...raw,
    id: raw.id || makeId(),
    text: String(raw.text || '').trim(),
    origin: ORIGINS.includes(raw.origin) ? raw.origin : 'manual',
    created_at: raw.created_at || nowIso(),
    updated_at: raw.updated_at || raw.created_at || nowIso(),
    status,
    sectionRole: SECTION_ROLES.includes(raw.sectionRole) ? raw.sectionRole : null,
    titleCandidate: Boolean(raw.titleCandidate),
    locked: status === 'locked',
    prosody,
    craft,
    identity,
    features,
    // legacy top-level mirrors kept for existing components
    sentence_type:   features.sentence_type,
    temporal_stance: features.temporal_stance,
    pronoun_type:    features.pronoun_type,
    confidence:      raw.confidence ?? null,
  };
}

function normalizeStore(store) {
  const src = store && typeof store === 'object' ? store : {};
  return {
    hooks: Array.isArray(src.hooks) ? src.hooks.map(normalizeHook).filter(Boolean) : [],
    snapshots: Array.isArray(src.snapshots) ? src.snapshots : [],
  };
}

function makeId() {
  return 'hook_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

function load() {
  try {
    if (fs.existsSync(HOOKBOOK_FILE)) return normalizeStore(JSON.parse(fs.readFileSync(HOOKBOOK_FILE, 'utf8')));
  } catch (e) { console.error('HookBook load error:', e.message); }
  return { hooks: [], snapshots: [] };
}

function save(store) {
  try {
    fs.mkdirSync(path.dirname(HOOKBOOK_FILE), { recursive: true });
    const tmp = `${HOOKBOOK_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, HOOKBOOK_FILE);
  } catch (e) { console.error('HookBook save error:', e.message); }
}

let _store = load();

function getStore()       { return _store; }
function reloadStore()    { _store = load(); return _store; }

function findByText(text) {
  const key = String(text || '').toLowerCase().trim();
  if (!key) return null;
  return _store.hooks.find(h => h.text.toLowerCase().trim() === key) || null;
}

/**
 * Create a hook. Deduplicates by case-insensitive text.
 * @returns {{hook: object, deduplicated: boolean}}
 */
function createHook(input = {}) {
  const text = String(input.text || '').trim();
  if (!text) { const err = new Error('text is required'); err.status = 400; throw err; }
  if (text.length > 500) { const err = new Error('text must be 500 characters or fewer'); err.status = 400; throw err; }

  const existing = findByText(text);
  if (existing) return { hook: existing, deduplicated: true };

  const hook = normalizeHook({
    ...input,
    id: input.id || makeId(),
    text,
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  _store.hooks.push(hook);
  save(_store);
  return { hook, deduplicated: false };
}

/**
 * Update allowed fields. Nested prosody/craft/identity/features are merged.
 * @returns {object|null} updated hook, or null if not found
 */
function updateHook(id, patch = {}) {
  const hook = _store.hooks.find(h => h.id === id);
  if (!hook) return null;

  const next = { ...hook };
  const scalar = ['text', 'origin', 'sectionRole', 'titleCandidate', 'status', 'locked'];
  for (const key of scalar) {
    if (patch[key] !== undefined) next[key] = patch[key];
  }
  for (const key of ['prosody', 'craft', 'identity', 'features']) {
    if (patch[key] && typeof patch[key] === 'object') next[key] = { ...(hook[key] || {}), ...patch[key] };
  }
  if (patch.text !== undefined) next.text = String(patch.text).trim();
  next.updated_at = nowIso();

  const normalized = normalizeHook(next);
  Object.assign(hook, normalized);
  save(_store);
  return hook;
}

function deleteHook(id) {
  const idx = _store.hooks.findIndex(h => h.id === id);
  if (idx === -1) return false;
  _store.hooks.splice(idx, 1);
  save(_store);
  return true;
}

/**
 * Add extracted hooks (journal/generation pipeline).
 * @param {Array<{text,confidence,features}>} hooks
 * @param {string} origin - 'journal' | 'generation' | 'manual' | 'cypher'
 */
function addHooks(hooks, origin = 'journal') {
  let added = 0;
  for (const h of hooks || []) {
    if (!h || !h.text) continue;
    const res = createHook({
      text: h.text,
      origin: ORIGINS.includes(origin) ? origin : 'journal',
      confidence: h.confidence,
      features: h.features || {},
      sentence_type: h.features?.sentence_type,
      temporal_stance: h.features?.temporal_stance,
      pronoun_type: h.features?.pronoun_type,
    });
    if (!res.deduplicated) added++;
  }
  return added;
}

/**
 * Get profile derived from all hooks in store.
 */
function getProfile() {
  const { mapHooksToIdentity } = require('./hookIdentityMapper');
  return mapHooksToIdentity(_store.hooks.map(h => ({
    text: h.text,
    confidence: h.confidence || 0.5,
    features: {
      sentence_type:    h.features?.sentence_type,
      temporal_stance:  h.features?.temporal_stance,
      pronoun_type:     h.features?.pronoun_type,
      emotional_weight: h.features?.emotional_weight ?? 0.5,
    },
  })));
}

module.exports = {
  getStore, reloadStore, addHooks, getProfile, save,
  normalizeHook, normalizeStore,
  createHook, updateHook, deleteHook, findByText,
  HOOKBOOK_FILE, ORIGINS, STATUSES, SECTION_ROLES, MOMENTUM,
};
