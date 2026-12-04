/**
 * generator.js — AI layer. Section-by-section generation via structured prompts (no freeform).
 * - Retries transient failures (429 / 5xx / 529) with exponential backoff.
 * - One canonical section shape everywhere: { type, goal, index, key, content, lyrics, source }
 *   (`lyrics` is kept as an alias of `content` for older UI code).
 * - Provider abstraction (Claude default, OpenAI optional).
 */
const { buildSectionPrompt } = require('./promptBuilder');
const { generateSectionFallback } = require('../engine/fallbackGenerator');

const CLAUDE_MODELS = {
  'claude-haiku-5-5':  'Haiku 5.5  — fastest, cheapest, good for drafts',
  'claude-sonnet-5-5': 'Sonnet 5.5 — best balance of quality + cost (default)',
  'claude-opus-5-5':   'Opus 5.5   — highest quality',
};
const DEFAULT_CLAUDE_MODEL = process.env.HABITAT_DEFAULT_MODEL || 'claude-sonnet-5-5';
const API_URL = 'https://api.anthropic.com/v1/messages';
const RETRYABLE = new Set([429, 500, 502, 503, 504, 529]);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const backoffMs = attempt => (Number(process.env.HABITAT_RETRY_BASE_MS) || 600) * 2 ** attempt * (0.75 + Math.random() * 0.5);

async function apiError(response, model) {
  const err  = await response.json().catch(() => ({}));
  const msg  = err.error?.message || response.statusText;
  const type = err.error?.type || '';
  let out;
  if (type === 'authentication_error' || /invalid x-api-key/i.test(msg)) out = new Error('Invalid API key — check the key you entered on the Landing screen.');
  else if (type === 'permission_error' || response.status === 404) out = new Error(`Model "${model}" not available on your API tier. Try another model.`);
  else if (type === 'overloaded_error' || response.status === 529) out = new Error('Anthropic API is overloaded. Wait a moment and try again.');
  else if (response.status === 429) out = new Error('Rate limit hit. Wait a few seconds, then retry.');
  else out = new Error(`Claude API error (${response.status}): ${msg}`);
  out.status = response.status;
  return out;
}

async function fetchClaude(body, apiKey, { signal, retries = 2 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(API_URL, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body),
      });
      if (response.ok) return response;
      lastErr = await apiError(response, body.model);
      if (!RETRYABLE.has(response.status) || attempt === retries) throw lastErr;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastErr = e;
      if (e.status && !RETRYABLE.has(e.status)) throw e;     // permanent API error
      if (attempt === retries) throw e;
    }
    await sleep(backoffMs(attempt));
  }
  throw lastErr;
}

async function callClaude(systemPrompt, userPrompt, apiKey, model) {
  const resolvedModel = model || DEFAULT_CLAUDE_MODEL;
  const response = await fetchClaude({
    model: resolvedModel, max_tokens: 2048, system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  }, apiKey);
  const data = await response.json();
  const text = data.content?.[0]?.text?.trim() || '';
  if (!text) throw new Error('Claude returned an empty response. Try regenerating.');
  return text;
}

/** Async generator yielding text tokens. Buffers partial SSE lines across network chunks. */
async function* streamClaudeTokens(systemPrompt, userPrompt, apiKey, model, signal) {
  const response = await fetchClaude({
    model: model || DEFAULT_CLAUDE_MODEL, max_tokens: 1024, stream: true, system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  }, apiKey, { signal });
  const reader = response.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      let evt;
      try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta') yield evt.delta.text;
      if (evt.type === 'error') throw new Error(evt.error?.message || 'Stream error');
    }
  }
}

async function callOpenAI(systemPrompt, userPrompt, apiKey) {
  const body = {
    model: process.env.HABITAT_OPENAI_MODEL || 'gpt-4o',
    messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
    max_tokens: 1024, temperature: 0.85,
  };
  let lastErr;
  for (let attempt = 0; attempt <= 2; attempt++) {        // retry transient 429/5xx like Claude
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        const data = await response.json();
        return data.choices[0]?.message?.content?.trim() || '';
      }
      const err = await response.json().catch(() => ({}));
      lastErr = new Error(`OpenAI API error (${response.status}): ${err.error?.message || response.statusText}`);
      lastErr.status = response.status;
      if (!RETRYABLE.has(response.status) || attempt === 2) throw lastErr;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastErr = e;
      if (e.status && !RETRYABLE.has(e.status)) throw e;
      if (attempt === 2) throw e;
    }
    await sleep(backoffMs(attempt));
  }
  throw lastErr;
}

/** Canonical section shape. */
function normalizeSection(section = {}, content = '', source = 'api') {
  const text = (content ?? '').toString();
  return { type: section.type, goal: section.goal, index: section.index, key: section.key, content: text, lyrics: text, source };
}

async function generateSection({ section, persona, message, style, previousSections = [], apiKey, provider = 'claude', model }) {
  const { systemPrompt, userPrompt } = buildSectionPrompt(section, persona, message, style, previousSections);
  const text = (provider === 'openai'
    ? await callOpenAI(systemPrompt, userPrompt, apiKey)
    : await callClaude(systemPrompt, userPrompt, apiKey, model)).trim();
  if (!text) throw new Error('AI returned an empty response.');   // empty keyed output → keyless fallback
  return normalizeSection(section, text, 'api');
}

async function generateFullSong({ structure, persona, message, style, apiKey, provider = 'claude', model, onProgress }) {
  const generated = [];
  for (const section of structure.sections) {
    let s;
    try {
      s = await generateSection({ section, persona, message, style, previousSections: generated, apiKey, provider, model });
    } catch (err) {
      // Per-section failure falls back to the template for THIS section only;
      // one bad section must not abort the whole song. Caller can inspect source==='fallback'.
      if (err.name === 'AbortError') throw err;
      const content = generateSectionFallback({ sectionType: section.type, persona, message, structure });
      s = normalizeSection(section, content, 'fallback');
    }
    generated.push(s);
    if (typeof onProgress === 'function') onProgress({ completed: generated.length, total: structure.sections.length, latest: s });
  }
  return generated;
}

function formatSong(sections) {
  return sections.map(s => `[${(s.type || 'section').toUpperCase()}]\n${s.content ?? s.lyrics ?? ''}`).join('\n\n');
}

module.exports = {
  CLAUDE_MODELS, DEFAULT_CLAUDE_MODEL,
  generateSection, generateFullSong, formatSong, normalizeSection, streamClaudeTokens,
  callClaude, callOpenAI,
};
