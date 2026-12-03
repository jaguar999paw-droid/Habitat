/**
 * config.js — single place for runtime configuration (env-driven, safe defaults).
 * Nothing here is secret. API keys are never read from or stored in config.
 */
const fs   = require('fs');
const os   = require('os');
const path = require('path');

const DATA_DIR = process.env.HABITAT_DATA_DIR || path.join(os.homedir(), '.habitat-sessions');
fs.mkdirSync(DATA_DIR, { recursive: true });

const ML_URL  = process.env.ML_URL || process.env.ML_SERVICE_URL || 'http://localhost:3002';
// Bind to loopback by default; set HOST=0.0.0.0 deliberately (e.g. in a container).
const HOST    = process.env.HOST || '127.0.0.1';
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS ||
  'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map(s => s.trim()).filter(Boolean);

/** Write JSON atomically (tmp file + rename) so a crash never leaves a half-written file. */
function atomicWriteJson(file, obj) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}

module.exports = { DATA_DIR, ML_URL, HOST, ALLOWED_ORIGINS, atomicWriteJson };
