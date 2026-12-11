/**
 * server.js — Habitat Songwriting Engine Backend v3
 *
 * Routes:
 *   POST /api/analyze     → Parse identity (ML-enhanced, rule-based fallback)
 *   POST /api/generate    → Generate full song
 *   POST /api/section     → Generate / regenerate a single section
 *   POST /api/save        → Save session to ~/.habitat-sessions/[timestamp].json
 *   GET  /api/sessions    → List saved sessions
 *   GET  /api/health      → Health check (includes ML service status)
 *
 * v3 changes:
 *   - /api/analyze now passes craft + identityConfig from overrides
 *     through to mapStyle() → promptBuilder (craft layer + 6-angle identity)
 *   - message.identityConfig is set from overrides so promptBuilder can access it
 *   - version bumped to 3.0.0
 */

require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
const os      = require('os');

const { runAnalysis, PipelineError } = require('../engine/pipeline');
const { DATA_DIR: SESSIONS_DIR, ML_URL, HOST, ALLOWED_ORIGINS, atomicWriteJson } = require('./config');
const { buildPersona }     = require('../engine/personaBuilder');
const { extractMessage }   = require('../engine/messageExtractor');
const { planStructure }    = require('../engine/structurePlanner');
const { mapStyle }         = require('../engine/styleMapper');
const { analyzeReference } = require('../engine/referenceAnalyzer');
const { validateOverrides }         = require('../engine/identitySchema');
const { detectPropertyTensions, applyTensionsToCraft, buildTensionSummary } = require('../engine/propertyTensionEngine');
const { buildIdentityVector, computeDrift } = require('../engine/identityDrift');

const { generateFullSong, generateSection, formatSong, normalizeSection, streamClaudeTokens, callOpenAI } = require('../ai/generator');
const { buildSectionPrompt } = require('../ai/promptBuilder');
const { generateFallback, generateSectionFallback, formatSong: formatFallback } = require('../engine/fallbackGenerator');

const app  = express();
const PORT = process.env.PORT || 3001;

// Server-side API key (P2): env key is used when the request doesn't carry one.
// A per-request body key always wins. Keys are never logged.
let APP_VERSION = '0.0.0';
try { APP_VERSION = require('../package.json').version || APP_VERSION; } catch { /* keep default */ }

const SERVER_API_KEY = process.env.ANTHROPIC_API_KEY || process.env.HABITAT_API_KEY || null;
// Server-side key applies to Claude only; OpenAI requests need their own key.
const resolveApiKey = (requestKey, provider = 'claude') => requestKey || (provider === 'openai' ? null : SERVER_API_KEY);

const withAlias = s => ({ ...s, content: s.content ?? s.lyrics, lyrics: s.lyrics ?? s.content });

app.use(cors({
  origin: (origin, cb) => (!origin || ALLOWED_ORIGINS.includes(origin)) ? cb(null, true) : cb(new Error('Origin not allowed')),
}));
app.use(express.json({ limit: '2mb' }));

// ── Health ────────────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let mlStatus = 'unavailable';
  try {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 400);
    const r = await fetch(`${ML_URL}/ml/health`, { signal: controller.signal });
    if (r.ok) mlStatus = (await r.json()).status;
  } catch { /* ML offline */ }
  // mlUsed reports truthfully whether the ML service is currently usable, not merely configured.
  res.json({ status: 'ok', version: APP_VERSION, engine: 'Habitat Songwriting Engine', mlService: mlStatus, mlUsed: mlStatus === 'ok' });
});

// ── Analyze Identity ──────────────────────────────────────────────────────────
/**
 * POST /api/analyze
 * Body: {
 *   answers: { whoAreYouNot, emotionalTruth, socialConflict, mainIdea, referenceText },
 *   overrides?: {
 *     rawness: 0-100,
 *     rhymeScheme: 'AABB'|'ABAB'|...,
 *     energyValue: 0-100,
 *     craft: { rhetoricalDevices, humorType, humorIntensity, rhymeType, meter,
 *              dictionLevel, grammarIntentionality, momentum, resolution,
 *              narratorMorality, stance, themeSensitivity, restraint, ... },
 *     identityConfig: { past, present, future, controls, alterEgos, activeAlterEgo }
 *   }
 * }
 */
app.post('/api/analyze', async (req, res) => {
  try {
    const { answers, overrides = {}, inferenceOverrides = {} } = req.body || {};
    res.json(await runAnalysis({ answers, overrides, inferenceOverrides }));
  } catch (err) {
    if (err instanceof PipelineError) return res.status(err.status).json({ error: err.message, schemaErrors: err.schemaErrors });
    console.error('Analyze error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Prompt Debug (P2) ─────────────────────────────────────────────────────────
// POST /api/debug/prompt — run the analysis pipeline and return the fully
// assembled system+user prompt for every planned section. No API key needed;
// nothing is sent to any LLM. Body mirrors /api/analyze.
app.post('/api/debug/prompt', async (req, res) => {
  try {
    const { answers, overrides = {}, inferenceOverrides = {}, previousSections = [] } = req.body || {};
    const analysis = await runAnalysis({ answers, overrides, inferenceOverrides });
    const { persona, message, structure, style } = analysis;
    const sections = structure.sections.map((section) => {
      const { systemPrompt, userPrompt } = buildSectionPrompt(section, persona, message, style, previousSections);
      return { key: section.key, type: section.type, goal: section.goal, index: section.index, systemPrompt, userPrompt };
    });
    res.json({
      success: true, sections,
      persona, message, structure, style,
      identityFrame: structure.sections.map(s => ({ key: s.key, type: s.type, goal: s.goal })),
    });
  } catch (err) {
    if (err instanceof PipelineError) return res.status(err.status).json({ error: err.message, schemaErrors: err.schemaErrors });
    console.error('Prompt debug error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// -- Generate Full Song --------------------------------------------------------------------
// AI and agent API keys are OPTIONAL and must NEVER block song generation.
//   - No key (per-request `apiKey` OR server `ANTHROPIC_API_KEY`/`HABITAT_API_KEY`) →
//     keyless rule-based `engine/fallbackGenerator.js`.
//   - A keyed provider (`claude`/`openai`; any other `provider` value is ignored)
//     that fails — missing/invalid/agent key, network, overload, unknown model —
//     falls back to the keyless engine. Song generation is not gated on any key.
app.post('/api/generate', async (req, res) => {
  try {
    const body = req.body || {};
    const { persona = {}, message = {}, structure = {}, style = {}, apiKey, model, qualityLoop = true, qualityThreshold } = body;
    // Only `claude`/`openai` are real keyed providers; anything else (incl. "agent") → keyless.
    const provider = body.provider === 'openai' ? 'openai' : 'claude';
    const key = resolveApiKey(apiKey, provider);

    const baseMetadata = {
      archetype: persona?.archetype,
      coreMessage: message?.coreMessage,
      structure: structure?.conflictType,
      language: persona?.languageMix,
    };
    const keylessSong = () => {
      const sections = generateFallback({ persona, message, structure, style }).map(withAlias);
      return { sections, song: formatFallback(sections) };
    };

    // ── Keyless: no AI/agent key sought or required ─────────────────────────
    if (!key) {
      const { sections, song } = keylessSong();
      return res.json({ success: true, sections, song, metadata: { ...baseMetadata, source: 'fallback' } });
    }

    // ── Keyed AI is an optional final-step enhancement; never blocks output ──
    let sections;
    try {
      sections = await generateFullSong({ structure, persona, message, style, apiKey: key, provider, model });
      if (!Array.isArray(sections) || sections.length === 0) throw new Error('AI returned no sections');
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      const { sections: ks, song } = keylessSong();
      return res.json({
        success: true, sections: ks, song,
        metadata: { ...baseMetadata, source: 'fallback' },
        aiError: err.message,                 // keyed AI failed → keyless song; not blocked
      });
    }

    // P2-14 quality loop: score via ML /hookbook/coherence + /scheme, regenerate
    // sections below threshold once. No-op when ML is offline; never breaks output.
    let quality = null;
    if (qualityLoop && await mlReachable()) {
      try {
        const { applyQualityLoop } = require('../engine/qualityLoop');
        const result = await applyQualityLoop(sections, {
          threshold: Number(qualityThreshold) || Number(process.env.QUALITY_THRESHOLD) || 60,
          check: mlCoherenceCheck,
          regenerate: (section, previousSections) =>
            generateSection({ section, persona, message, style, previousSections, apiKey: key, provider, model }),
        });
        sections = result.sections;
        quality = result.quality;
      } catch (e) { console.error('Quality loop skipped:', e.message); }
    }

    const formatted = formatSong(sections);

    res.json({
      success: true, sections, song: formatted,
      metadata: { ...baseMetadata, ...(quality ? { quality } : {}) },
    });
  } catch (err) {
    console.error('Generate error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── Generate / Regenerate Single Section ─────────────────────────────────────
// AI and agent API keys are OPTIONAL and must NEVER block section regeneration.
// No key → keyless; keyed provider failure → keyless fallback section.
app.post('/api/section', async (req, res) => {
  try {
    const { section, persona, message, structure = {}, style, previousSections = [], apiKey, model, seed = 0 } = req.body || {};
    // Only `claude`/`openai` are real keyed providers; anything else (incl. "agent") → keyless.
    const provider = (req.body || {}).provider === 'openai' ? 'openai' : 'claude';
    const key = resolveApiKey(apiKey, provider);

    const keylessSection = () => {
      const content = generateSectionFallback({ sectionType: section?.type, persona, message, structure });
      return { ...section, content, lyrics: content, source: 'fallback' };
    };

    if (!key) return res.json({ success: true, section: keylessSection() });

    const styleWithSeed = seed > 0
      ? { ...style, seedHint: `Variation ${seed} — use a different angle, metaphor, or opening line.` }
      : style;

    try {
      const generated = await generateSection({ section, persona, message, style: styleWithSeed, previousSections, apiKey: key, provider, model });
      return res.json({ success: true, section: generated });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      // keyed AI failed (invalid/agent key, network, …) → keyless; not blocked
      return res.json({ success: true, section: keylessSection(), aiError: err.message });
    }
  } catch (err) {
    console.error('Section generation error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── Save Session ──────────────────────────────────────────────────────────────
app.post('/api/save', (req, res) => {
  try {
    const timestamp = Date.now();
    const filepath  = path.join(SESSIONS_DIR, `session-${timestamp}.json`);
    
    // Build session object
    const session = {
      ...req.body,
      savedAt: new Date().toISOString(),
      id: timestamp,
    };

    // Add identity_vector snapshot if parsed and persona are present
    if (req.body.parsed && req.body.persona) {
      session.identity_snapshot = {
        timestamp: timestamp,
        identity_vector: buildIdentityVector(req.body.parsed, req.body.persona),
      };
    }

    atomicWriteJson(filepath, session);
    res.json({ success: true, id: timestamp, filename: `session-${timestamp}.json`, path: filepath });
  } catch (err) {
    console.error('Save error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── List Sessions ─────────────────────────────────────────────────────────────
app.get('/api/sessions', (req, res) => {
  try {
    const sessions = fs.readdirSync(SESSIONS_DIR)
      .filter(f => f.endsWith('.json')).sort().reverse().slice(0, 50)
      .map(f => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, f), 'utf8'));
          return { id: data.id, savedAt: data.savedAt, archetype: data.metadata?.archetype, coreMessage: data.metadata?.coreMessage, filename: f };
        } catch { return { filename: f, error: 'parse error' }; }
      });
    res.json({ success: true, sessions, count: sessions.length });
  } catch (err) {
    console.error('Sessions list error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── Get One Session (for Song Library restore) ───────────────────────────────
app.get('/api/sessions/:id', (req, res) => {
  try {
    const id = String(req.params.id);
    if (!/^\d{1,16}$/.test(id)) return res.status(400).json({ error: 'Invalid session id' });
    const filepath = path.join(SESSIONS_DIR, `session-${id}.json`);
    if (!fs.existsSync(filepath)) return res.status(404).json({ error: 'Session not found' });
    const session = JSON.parse(fs.readFileSync(filepath, 'utf8'));
    res.json({ success: true, session });
  } catch (err) {
    console.error('Session read error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── Session Delta ────────────────────────────────────────────────────────────
/**
 * POST /api/delta
 * Body: { currentParsed, sessionId }
 * Compares current parse against a saved session, returns deltas in persona properties.
 */
app.post('/api/delta', (req, res) => {
  try {
    const { currentParsed, sessionId } = req.body;
    if (!sessionId) return res.json({ hasPrevious: false });
    if (!/^\d{1,16}$/.test(String(sessionId))) return res.status(400).json({ error: 'Invalid sessionId' });

    const sessionFile = path.join(SESSIONS_DIR, `session-${sessionId}.json`);
    if (!fs.existsSync(sessionFile)) return res.json({ hasPrevious: false });

    const previous = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
    const prevParsed = previous.parsed;
    if (!prevParsed) return res.json({ hasPrevious: false });

    const deltas = {};

    // Emotion delta
    const prevPrimary = prevParsed.emotions?.[0]?.emotion;
    const currPrimary = currentParsed.emotions?.[0]?.emotion;
    if (prevPrimary && currPrimary && prevPrimary !== currPrimary)
      deltas.emotion = { from: prevPrimary, to: currPrimary };

    // Conflict delta
    const prevConflict = prevParsed.conflicts?.[0]?.type;
    const currConflict = currentParsed.conflicts?.[0]?.type;
    if (prevConflict && currConflict && prevConflict !== currConflict)
      deltas.conflict = { from: prevConflict, to: currConflict };

    // Temporal delta
    const prevTemporal = prevParsed.temporalProfile?.temporal?.dominant;
    const currTemporal = currentParsed.temporalProfile?.temporal?.dominant;
    if (prevTemporal && currTemporal && prevTemporal !== currTemporal)
      deltas.temporal = { from: prevTemporal, to: currTemporal };

    // Conflict score delta
    const prevScore = prevParsed.temporalProfile?.conflictScore || 0;
    const currScore = currentParsed.temporalProfile?.conflictScore || 0;
    const scoreDiff = Math.round((currScore - prevScore) * 100);
    if (Math.abs(scoreDiff) >= 10)
      deltas.conflictScore = { from: Math.round(prevScore * 100), to: Math.round(currScore * 100), diff: scoreDiff };

    const hasDelta = Object.keys(deltas).length > 0;
    const insight  = hasDelta
      ? Object.entries(deltas).map(([k, v]) => `${k}: ${v.from} → ${v.to}`).join(' · ')
      : null;

    res.json({ hasPrevious: true, hasDelta, deltas, insight });
  } catch (err) {
    console.error('Delta error:', err);
    res.status(500).json({ error: err.message });
  }
});


// ── Intent API Routes (Phase 2) ──────────────────────────────────────────────
const journalRoutes  = require('./routes/journalRoutes');
const hookbookRoutes = require('./routes/hookbookRoutes');
const identityRoutes = require('./routes/identityRoutes');

app.use('/api/journal',  journalRoutes);
app.use('/api/hookbook', hookbookRoutes);
app.use('/api/identity', identityRoutes);

// ── Hook Book Proxy Routes ─────────────────────────────────────────────────────
// These proxy to the Python ML service hookbook endpoints

const ML_BASE = ML_URL;

/** Is the ML service reachable right now? (quality loop is skipped when offline) */
async function mlReachable() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 600);
    const r = await fetch(`${ML_BASE}/ml/health`, { signal: controller.signal });
    clearTimeout(timer);
    return r.ok;
  } catch { return false; }
}

/** Per-section coherence + rhyme scheme via ML. Returns null when nothing to score. */
async function mlCoherenceCheck(section) {
  const lines = String(section.content ?? section.lyrics ?? '').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const [coh, scheme] = await Promise.all([
    proxyToML('/hookbook/coherence', { lines }),
    proxyToML('/hookbook/scheme', { lines }).catch(() => ({ scheme: null })),
  ]);
  return {
    score: typeof coh?.score === 'number' ? coh.score : null,
    notes: coh?.notes ?? null,
    scheme: scheme?.scheme ?? coh?.scheme ?? null,
  };
}

async function proxyToML(path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch(ML_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return await r.json();
  } catch(e) {
    clearTimeout(timer);
    throw e;
  }
}

// POST /api/hookbook/syllables   — syllable count per line
app.post('/api/hookbook/syllables', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/syllables', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/rhymes      — perfect + near rhymes for a word
app.post('/api/hookbook/rhymes', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/rhymes', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/stress      — stress pattern + meter
app.post('/api/hookbook/stress', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/stress', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/scheme      — end rhyme scheme detection
app.post('/api/hookbook/scheme', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/scheme', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/devices     — literary device detection
app.post('/api/hookbook/devices', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/devices', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/grammar     — grammar intelligence
app.post('/api/hookbook/grammar', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/grammar', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/synonyms    — songwriting synonyms
app.post('/api/hookbook/synonyms', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/synonyms', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/coherence   — verse coherence score
app.post('/api/hookbook/coherence', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/coherence', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/analyze     — full Hook Book analysis (all-in-one)
app.post('/api/hookbook/analyze', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/analyze', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});

// POST /api/hookbook/suggest     — real-time NLP suggestive writing feedback
app.post('/api/hookbook/suggest', async (req, res) => {
  try { res.json(await proxyToML('/hookbook/suggest', req.body)); }
  catch(e) { res.status(503).json({ error: e.message }); }
});



// ── SSE Streaming: /api/section/stream ───────────────────────────────────────
// Streams a single section token-by-token using Server-Sent Events.
// Sends: data: {token: str}  for each content chunk
//        data: {done: true, section: {...}}  when complete
//        data: {error: str}  on missing required input (not on keyed-AI failure)
//
// AI and agent API keys are OPTIONAL and must NEVER block song generation.
// No key → keyless fallback stream. Keyed provider (`claude`/`openai`; any other
// `provider` value is ignored) that fails → keyless fallback stream. `provider`
// is honored; keyed streaming for OpenAI emits one token; Claude streams.
app.post('/api/section/stream', async (req, res) => {
  const { section, persona, message, structure = {}, style, previousSections = [], apiKey, model, seed = 0 } = req.body || {};
  // Only `claude`/`openai` are real keyed providers; anything else (incl. "agent") → keyless.
  const provider = (req.body || {}).provider === 'openai' ? 'openai' : 'claude';
  const key = resolveApiKey(apiKey, provider);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (obj) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`); };
  const abort = new AbortController();
  // SSE heartbeat: comment lines keep proxies/clients from timing out on slow first tokens.
  const heartbeat = setInterval(() => { if (!res.writableEnded) res.write(': keep-alive\n\n'); }, Number(process.env.SSE_HEARTBEAT_MS) || 15000);
  const stopHeartbeat = () => clearInterval(heartbeat);
  res.on('close', () => { stopHeartbeat(); abort.abort(); });   // client went away -> stop paying for tokens

  // keyless fallback, streamed line by line; never requires any AI/agent key
  const sendKeyless = async () => {
    const content = generateSectionFallback({ sectionType: section?.type, persona, message, structure });
    for (const line of content.split('\n')) { send({ token: line + '\n' }); await new Promise(r => setTimeout(r, 35)); }
    send({ done: true, section: normalizeSection(section || {}, content, 'fallback') });
  };

  try {
    if (!section || !persona || !message || !style) {
      send({ error: 'section, persona, message and style are required' });
      stopHeartbeat();
      return res.end();
    }

    // ── Keyless: no AI/agent key sought or required ─────────────────────────
    if (!key) {
      await sendKeyless();
      stopHeartbeat();
      return res.end();
    }

    // ── Keyed AI is an optional enhancement; any failure → keyless stream ────
    try {
      const styleWithSeed = seed > 0
        ? { ...style, seedHint: `Variation ${seed} — use a different angle, metaphor, or opening line.` }
        : style;
      const { systemPrompt, userPrompt } = buildSectionPrompt(section, persona, message, styleWithSeed, previousSections);

      if (provider === 'openai') {
        const text = (await callOpenAI(systemPrompt, userPrompt, key)).trim();
        if (!text) throw new Error('OpenAI returned an empty response.');
        send({ token: text });
        send({ done: true, section: normalizeSection(section, text, 'api') });
      } else {
        let full = '';
        for await (const token of streamClaudeTokens(systemPrompt, userPrompt, key, model, abort.signal)) {
          full += token;
          send({ token });
        }
        if (!full.trim()) throw new Error('Claude returned an empty response.');
        send({ done: true, section: normalizeSection(section, full.trim(), 'api') });
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        // client went away; nothing to send
      } else {
        // keyed AI failed (invalid/agent key, network, overload, …) → keyless; not blocked
        await sendKeyless();
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') send({ error: err.message });
  }
  stopHeartbeat();
  res.end();
});

// -- Error handling (JSON, no stack traces to clients) -------------------------------------
app.use((err, req, res, next) => {                // eslint-disable-line no-unused-vars
  if (err && err.message === 'Origin not allowed') return res.status(403).json({ error: 'Origin not allowed' });
  if (err && err.type === 'entity.parse.failed')  return res.status(400).json({ error: 'Invalid JSON body' });
  console.error('Unhandled error:', err && err.message);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Internal server error' });
});

// -- Start ---------------------------------------------------------------------------------
if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`\nHabitat Songwriting Engine v3 — http://${HOST}:${PORT}`);
    console.log(`   ML Service: ${ML_URL}`);
    console.log(`   Data dir:   ${SESSIONS_DIR}\n`);
  });
}

module.exports = app;
