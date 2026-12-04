#!/usr/bin/env node
/**
 * seed-demo.js — "perfect mapping" demo seeder for pitching.
 *
 * Reads mock/identity-seed.json (FICTIONAL persona), runs the REAL engine:
 *   1. runAnalysis()              → parsed identity → persona → message → structure → style
 *   2. unbiased-identity scoring  → authenticity / consistency / depth / nuance + bias flags
 *   3. keyless song generation    → engine/fallbackGenerator.js (NO AI key, no network)
 *
 * Writes mock/expected-output.json (regenerable artifact) and prints a readable summary
 * proving: actual UNBIASED IDENTITY in  →  songwriting MESSAGE + persona + structure out.
 *
 * Usage:
 *   node scripts/seed-demo.js                         # offline, writes mock/expected-output.json
 *   node scripts/seed-demo.js --post http://127.0.0.1:3001
 *       → also POSTs to a running backend:
 *           POST /api/identity/config            (seed identity)
 *           POST /api/identity/unbiased-assessment
 *           POST /api/identity/6angle-profile
 *           POST /api/analyze                    (capture mapping)
 *           POST /api/generate                   (keyless song; apiKey omitted → fallback)
 *           POST /api/save                       (session)
 *   node scripts/seed-demo.js --out <path>       # choose output path
 *
 * NO API KEY IS READ OR REQUIRED. AI is optional; generation falls back to the engine.
 */
'use strict';

const fs   = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { runAnalysis } = require(path.join(ROOT, 'engine', 'pipeline'));
const { scoreAuthenticity, scoreConsistency, scoreDepth, scoreNuance } = require(path.join(ROOT, 'engine', 'metrics'));
const { generateFallback, formatSong } = require(path.join(ROOT, 'engine', 'fallbackGenerator'));

function arg(flag, dflt = null) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

async function post(base, route, body) {
  const res = await fetch(base.replace(/\/$/, '') + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${route} → HTTP ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

// Mirror backend/routes/identityRoutes.js POST /api/identity/unbiased-assessment exactly.
function unbiasedAssessment({ journalEntries = [], hookData = {}, userSliders = {} }) {
  const authenticity = scoreAuthenticity(journalEntries);
  const consistency  = scoreConsistency(journalEntries);
  const depth        = scoreDepth(journalEntries);
  const nuance       = scoreNuance(journalEntries, hookData, userSliders);
  const overall = Math.round((authenticity + consistency + depth + nuance) / 4);
  return {
    scorecard: {
      authenticity: Math.min(100, authenticity),
      consistency:  Math.min(100, consistency),
      depth:        Math.min(100, depth),
      nuance:       Math.min(100, nuance),
    },
    bias: {
      selfFlattery: authenticity < 50 ? 'medium' : 'low',
      shadowDenial: (userSliders.vulnerability_level ?? 50) < 30 ? 'high' : (userSliders.vulnerability_level ?? 50) < 60 ? 'medium' : 'low',
      narrativeStability: consistency > 65 ? 'coherent' : consistency > 40 ? 'evolving' : 'contradictory',
    },
    overall,
    status: overall > 70 ? 'strong_foundation' : 'developing',
  };
}

async function main() {
  const seedPath = path.join(ROOT, 'mock', 'identity-seed.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const outPath = path.resolve(arg('--out', path.join(ROOT, 'mock', 'expected-output.json')));
  const postBase = arg('--post');

  console.log('══════════════════════════════════════════════════════════');
  console.log('  Habitat demo seed — unbiased identity → songwriting message');
  console.log('  (fictional persona; NO AI key; engine-only; offline-safe)');
  console.log('══════════════════════════════════════════════════════════\n');

  // 1 ── real engine analysis
  const analysis = await runAnalysis({ answers: seed.answers, overrides: seed.overrides });

  // 2 ── unbiased-identity scorecard (same scoring as the API route)
  const unbiased = unbiasedAssessment(seed.unbiasedAssessment);

  // 3 ── keyless song: NO apiKey passed anywhere
  const sections = generateFallback(analysis).map(s => ({ ...s, content: s.content ?? s.lyrics, lyrics: s.lyrics ?? s.content }));
  const song = formatSong(sections);

  const mapping = {
    identityIn: seed.answers,                       // raw, unfiltered, unbiased input
    overridesIn: seed.overrides,                    // explicit user controls (user always wins)
    parsedIdentity: analysis.parsed,
    persona: analysis.persona,
    message: analysis.message,                      // ← identity → message mapping
    unbiasedAssessment: unbiased,                   // ← measured unbiased-ness of the identity
    structure: analysis.structure,
    style: analysis.style,
    propertyTensions: analysis.propertyTensions,
    tensionSummary: analysis.tensionSummary,
    mlUsed: analysis.mlUsed,
  };

  const output = {
    generatedAt: new Date().toISOString(),
    engine: 'Habitat Songwriting Engine',
    aiUsed: false,
    aiRequired: false,
    note: 'AI is optional; this entire artifact was produced keyless, offline, from seeded identity.',
    ...mapping,
    song: { sections, formatted: song, source: 'fallback' },
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmp = `${outPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(output, null, 2));
  fs.renameSync(tmp, outPath);

  // ── readable pitch summary ──
  const s = unbiased.scorecard;
  console.log('── UNBIASED IDENTITY (measured, not claimed) ─────────────');
  console.log(`   authenticity ${s.authenticity}  consistency ${s.consistency}  depth ${s.depth}  nuance ${s.nuance}`);
  console.log(`   overall ${unbiased.overall}  status ${unbiased.status}  bias ${JSON.stringify(unbiased.bias)}`);
  console.log('\n── IDENTITY → PERSONA ────────────────────────────────────');
  console.log(`   archetype:     ${analysis.persona.archetype}`);
  console.log(`   primaryEmotion:${analysis.persona.primaryEmotion}`);
  console.log(`   energy:        ${analysis.persona.energy} (${analysis.persona.energyValue})`);
  console.log(`   perspective:   ${analysis.persona.perspective}`);
  console.log(`   languageMix:   ${analysis.persona.languageMix}`);
  console.log('\n── IDENTITY → MESSAGE (the mapping) ──────────────────────');
  console.log(`   coreMessage:   "${analysis.message.coreMessage}"`);
  console.log(`   subThemes:     ${(analysis.message.subThemes || []).join(', ') || '(none)'}`);
  const tp = analysis.message.temporalProfile;
  if (tp?.temporal) console.log(`   temporal:      dominant=${tp.temporal.dominant} relation=${tp.logicalRelation?.relation ?? 'n/a'} conflictScore=${Math.round((tp.conflictScore ?? 0) * 100)}`);
  console.log('\n── IDENTITY → SONG STRUCTURE ─────────────────────────────');
  console.log(`   conflictType:  ${analysis.structure.conflictType}`);
  console.log(`   sections:      ${analysis.structure.totalSections} — ${analysis.structure.sections.map(x => x.type).join(' → ')}`);
  console.log('\n── KEYLESS SONG (engine-only, no AI) ─────────────────────');
  console.log(`   sections generated: ${sections.length}; source=fallback; aiUsed=false`);
  console.log(`   first lines: ${(sections[0]?.content ?? '').split('\n').slice(0, 2).join(' / ')}`);
  console.log(`\n✓ full artifact written to ${path.relative(ROOT, outPath)}`);

  // ── optional: seed a LIVE backend over HTTP ──
  if (postBase) {
    console.log(`\n── seeding live backend at ${postBase} ──`);
    await post(postBase, '/api/identity/config', { userId: 'demo', config: seed.identityConfigProfile.config });
    const profile = await post(postBase, '/api/identity/6angle-profile', seed.identityConfigProfile);
    const assessment = await post(postBase, '/api/identity/unbiased-assessment', seed.unbiasedAssessment);
    const analyze = await post(postBase, '/api/analyze', { answers: seed.answers, overrides: seed.overrides });
    const generated = await post(postBase, '/api/generate', {
      persona: analyze.persona, message: analyze.message, structure: analyze.structure, style: analyze.style,
      qualityLoop: false, /* NO apiKey — keyless fallback */
    });
    const saved = await post(postBase, '/api/save', {
      answers: seed.answers, overrides: seed.overrides,
      parsed: analyze.parsed, persona: analyze.persona, message: analyze.message,
      structure: analyze.structure, style: analyze.style,
      song: generated.song, sections: generated.sections, metadata: { demo: true, source: generated.metadata?.source ?? 'fallback' },
    });
    console.log(`   6angle radar:  ${JSON.stringify(profile.radarValues)}`);
    console.log(`   assessment:    overall=${assessment.overall} status=${assessment.status}`);
    console.log(`   generated:     sections=${generated.sections?.length} source=${generated.metadata?.source}`);
    console.log(`   saved session: id=${saved.id} file=${saved.filename}`);
  }
}

main().catch(err => { console.error('seed-demo failed:', err); process.exit(1); });
