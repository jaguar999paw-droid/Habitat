'use strict';
/**
 * engine/journalSynthesizer.js
 *
 * Deterministic journal synthesis used by POST /api/journal/synthesize.
 * Reads raw entries and produces identity signals without rewriting the user's
 * words. ML is optional; this module is the offline-safe path.
 *
 * Output (additive contract):
 *   primaryEmotion, secondaryEmotions, subThemes, temporalProfile,
 *   duality, pireStage, languageMix, recommendedArchetype,
 *   highVoltageLines, contradictions, emotionTrajectory
 */

const { detectEmotions, detectConflicts, detectLanguageMix } = require('./identityParser');

const WHAT_NOT_CUES = /\b(i am not|i'm not|i refuse|i won'?t|i will never|never again|not who|not what|don'?t call me|stop calling me|no longer)\b/i;
const WHAT_CUES     = /\b(i am|i'm|i will|i'll|i want|i choose|i rise|i stand|i love|i need|i become|i'm becoming)\b/i;
const RESOLUTION_CUES = /\b(rise|heal|free|become|emerge|light|grow|forgive|release|choose)\b/i;
const METAPHOR_CUES = /\b(like|as if|as though|is a|are a|was a|were a|feels like|became|ghost|mirror|anchor|bridge|armor|mask|weight|river|ocean|fire|storm|house|door|war)\b/i;

function round(n, d = 2) { return Math.round(n * 10 ** d) / 10 ** d; }

function splitLines(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(s => s.length >= 12);
}

function joinSnippets(list, limit = 2, maxLen = 180) {
  const picked = list.slice(0, limit).join(' ').trim();
  return picked.length > maxLen ? picked.slice(0, maxLen - 1).trimEnd() + '…' : picked;
}

/** Score one line for "high voltage" (memorable, identity-bearing). */
function scoreLine(line) {
  const emotions = detectEmotions(line);
  const emotion = emotions[0]?.intensity || 0;
  const conflicts = detectConflicts(line);
  const conflict = Math.min(conflicts.length / 2, 1);
  const metaphor = METAPHOR_CUES.test(line) ? 1 : 0;
  const rhetorical = /[?!]/.test(line) || /^(don'?t|never|stop|let|be|hold|run|rise|stand|fight)\b/i.test(line) ? 1 : 0;

  const score = round(emotion * 0.40 + conflict * 0.25 + metaphor * 0.20 + rhetorical * 0.15);

  const reasons = [];
  if (emotion >= 0.5) reasons.push('high emotion');
  if (conflict > 0) reasons.push('conflict anchor');
  if (metaphor) reasons.push('metaphor');
  if (rhetorical) reasons.push('rhetorical force');

  return { text: line, score, reasons };
}

/** Top 3–5 lines, highest first. */
function highVoltageLines(entries, limit = 5) {
  const lines = [];
  for (const entry of entries) {
    for (const line of splitLines(entry.text)) lines.push(line);
  }
  const scored = lines.map(scoreLine).filter(l => l.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(3, Math.min(limit, scored.length)));
}

function buildDuality(entries) {
  const what = [];
  const whatNot = [];
  for (const entry of entries) {
    for (const line of splitLines(entry.text)) {
      if (WHAT_NOT_CUES.test(line)) whatNot.push(line);
      else if (WHAT_CUES.test(line)) what.push(line);
    }
    // The "Who are you NOT?" prompt is definitionally the what-not side.
    if (entry.promptIdx === 0) {
      const first = splitLines(entry.text)[0];
      if (first) whatNot.push(first);
    }
  }
  const whatText = joinSnippets(what);
  const whatNotText = joinSnippets(whatNot);
  const axis = whatText && whatNotText
    ? 'what I claim vs what I refuse'
    : whatText
      ? 'what I claim'
      : whatNotText
        ? 'what I refuse'
        : null;
  return { what: whatText || null, whatNot: whatNotText || null, axis };
}

function averageTemporal(entries) {
  const markers = entries
    .map(e => e.metadata?.temporalMarkers)
    .filter(Boolean);
  if (!markers.length) return { past: 0.33, present: 0.34, future: 0.33 };
  const sum = markers.reduce((acc, m) => ({
    past: acc.past + (m.past || 0),
    present: acc.present + (m.present || 0),
    future: acc.future + (m.future || 0),
  }), { past: 0, present: 0, future: 0 });
  const n = markers.length;
  return { past: round(sum.past / n), present: round(sum.present / n), future: round(sum.future / n) };
}

/**
 * PIRE stage heuristic (Past → Intermediate → Resolution → Emergence).
 * Documented as a heuristic, not a psychometric claim.
 */
function pireStage(temporal, allText) {
  const { past, present, future } = temporal || {};
  if (future >= past && future >= present) {
    return RESOLUTION_CUES.test(allText || '') ? 'Emergence' : 'Resolution';
  }
  if (present >= past) return 'Intermediate';
  return 'Past';
}

function recommendedArchetype(primaryEmotion) {
  switch (primaryEmotion) {
    case 'rage':
    case 'defiance': return 'The Defiant';
    case 'sadness':
    case 'shame':    return 'The Wounded';
    case 'hope':
    case 'peace':    return 'The Seeker';
    case 'longing':  return 'The Bridge Walker';
    default:         return 'The Seeker';
  }
}

function extractSubThemes(allText) {
  const text = String(allText || '').toLowerCase();
  const themes = [];
  if (/\b(strength|power|strong|resilien)/.test(text)) themes.push('Strength');
  if (/\b(family|belong|home|roots|blood)/.test(text)) themes.push('Belonging');
  if (/\b(transform|change|growth|become)/.test(text)) themes.push('Transformation');
  if (/\b(resist|defian|refuse|won'?t)/.test(text)) themes.push('Resistance');
  if (/\b(freedom|free|liberat|release)/.test(text)) themes.push('Freedom');
  return themes;
}

function detectContradictions(allText) {
  const text = String(allText || '').toLowerCase();
  const out = [];
  const strength = /strong|power|tough|resilien/.test(text);
  const fragility = /weak|fragile|vulnerable|broken|tired/.test(text);
  if (strength && fragility) {
    out.push({
      type: 'contradiction',
      claim1: 'Expresses strength and power',
      claim2: 'Expresses vulnerability and fragility',
      resolution: 'These are not mutually exclusive — strength often comes from acknowledging what is fragile.',
    });
  }
  const past = /\b(used to|was|were|back then|childhood)\b/.test(text);
  const future = /\b(will|going to|someday|one day|becom)/.test(text);
  if (past && future) {
    out.push({
      type: 'temporal',
      claim1: 'Grounded in the past self',
      claim2: 'Reaching toward a future self',
      resolution: 'The song can hold both: the origin and the becoming.',
    });
  }
  const belonging = /\b(family|home|belong|we|us|together)\b/.test(text);
  const isolation = /\b(alone|lonely|isolat|no one|nobody)\b/.test(text);
  if (belonging && isolation) {
    out.push({
      type: 'relational',
      claim1: 'Desire to belong',
      claim2: 'Experience of isolation',
      resolution: 'The tension is the song: wanting connection while feeling apart.',
    });
  }
  return out;
}

function aggregateEmotions(entries) {
  const freq = {};
  for (const entry of entries) {
    for (const em of entry.emotions || []) freq[em] = (freq[em] || 0) + 1;
  }
  const sorted = Object.entries(freq).sort(([, a], [, b]) => b - a);
  return {
    primaryEmotion: sorted[0]?.[0] || 'longing',
    secondaryEmotions: sorted.slice(1, 3).map(([e]) => e),
  };
}

function collectBreadcrumbs(entries) {
  return entries
    .flatMap(e => (e.metadata?.breadcrumbs || []).map(b => ({ ...b, at: b.at || e.timestamp })))
    .sort((a, b) => (a.at || 0) - (b.at || 0))
    .slice(-120);
}

/**
 * @param {Array<{text, emotions, promptIdx, timestamp, metadata}>} entries
 */
function synthesizeJournal(entries = []) {
  const allText = entries.map(e => e.text || '').join('\n');
  const { primaryEmotion, secondaryEmotions } = aggregateEmotions(entries);
  const temporalProfile = averageTemporal(entries);
  const languageMix = detectLanguageMix(allText);
  const duality = buildDuality(entries);
  const lines = highVoltageLines(entries);

  return {
    primaryEmotion,
    secondaryEmotions,
    temporalProfile,
    languageMix,
    duality,
    pireStage: pireStage(temporalProfile, allText),
    recommendedArchetype: recommendedArchetype(primaryEmotion),
    subThemes: extractSubThemes(allText),
    highVoltageLines: lines,
    contradictions: detectContradictions(allText),
    breadcrumbs: collectBreadcrumbs(entries),
    emotionTrajectory: {
      last7Days: entries.map(e => ({
        date: new Date(e.timestamp || Date.now()).toISOString().split('T')[0],
        dominantEmotions: e.emotions || [],
        score: e.metadata?.emotionCount || (e.emotions || []).length,
      })),
      trend: 'stable',
    },
  };
}

module.exports = {
  synthesizeJournal,
  highVoltageLines,
  buildDuality,
  pireStage,
  detectContradictions,
  scoreLine,
};
