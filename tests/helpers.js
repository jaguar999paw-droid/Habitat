// Shared test helpers. Tests never touch the network, the real data dir, or real API keys.
const os = require('os'); const fs = require('fs'); const path = require('path');

delete process.env.ANTHROPIC_API_KEY;               // tests always control keying explicitly
delete process.env.HABITAT_API_KEY;
process.env.HABITAT_DATA_DIR  = fs.mkdtempSync(path.join(os.tmpdir(), 'habitat-test-'));
process.env.ML_URL            = 'http://127.0.0.1:9';      // nothing listens here -> exercises ML-offline fallback
process.env.ML_TIMEOUT_MS     = '200';
process.env.HABITAT_RETRY_BASE_MS = '1';

const ANSWERS = {
  whoAreYouNot: "I am not what they said I was. I used to be stuck in the mtaa, scared and alone.",
  emotionalTruth: "I am afraid, but I will rise. I refuse to stay broken.",
  mainIdea: 'I rewrote myself',
};

/** Replace global fetch for api.anthropic.com only; everything else passes through. */
function mockAnthropic(handler) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://api.anthropic.com')) { calls.push({ url, body: JSON.parse(opts.body) }); return handler(calls.length, opts); }
    return real(url, opts);
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const jsonResponse = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

/** SSE body split into arbitrary byte chunks (to prove partial-line buffering works). */
function sseResponse(tokens, chunkSize = 17) {
  const text = tokens.map(t => `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } })}\n\n`).join('')
             + `data: ${JSON.stringify({ type: 'message_stop' })}\n\n`;
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += chunkSize) c.enqueue(bytes.slice(i, i + chunkSize)); c.close(); } });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

module.exports = { ANSWERS, mockAnthropic, jsonResponse, sseResponse };
