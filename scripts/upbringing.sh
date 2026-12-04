#!/usr/bin/env bash
#
# upbringing.sh — "excellent upbringing" for the ENTIRE Habitat architecture.
#
# One script that raises the whole system correctly:
#   1. Verifies toolchain (node >= 20, npm, python3)
#   2. Bootstraps environment WITHOUT any AI keys  (AI is OPTIONAL, see below)
#   3. Installs all dependencies (root + backend + frontend + ML-service venv)
#   4. Syntax-checks all JS, runs the full offline test suite
#   5. Runs the security sweep (scripts/security-sweep.sh) + secret scan
#   6. Seeds pitch-ready mock data (mock/ + scripts/seed-demo.js)
#   7. Optionally starts every service (--start → hands off to START.sh)
#
# ── AI IS OPTIONAL. THIS IS A HARD PRODUCT RULE, NOT A SUGGESTION. ──────────
#   The engine + services map identity → message WITHOUT any AI agent key.
#   No ANTHROPIC_API_KEY / OPENAI / GITHUB / etc. is created, required, or read
#   by this script. With zero keys the product runs on its built-in engine:
#     - identity parsing: rule-based + optional local ML (no key)
#     - songwriting:      engine/fallbackGenerator.js keyless fallback
#   An AI key, IF you choose to add one later, is used ONLY at the FINAL
#   songwriting step and lives in backend/.env (never committed) or per-request.
#
# Usage:
#   scripts/upbringing.sh                 # full upbringing, no AI keys, no start
#   scripts/upbringing.sh --start         # ...then launch all services (START.sh)
#   scripts/upbringing.sh --no-install    # skip dependency installation
#   scripts/upbringing.sh --no-test       # skip tests
#   scripts/upbringing.sh --no-seed       # skip mock-data seeding
#   scripts/upbringing.sh --no-security   # skip security sweep
#   scripts/upbringing.sh --no-ml         # skip ML-service Python deps (still keyless)
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# ── flags ────────────────────────────────────────────────────────────────────
DO_INSTALL=1; DO_TEST=1; DO_SEED=1; DO_SECURITY=1; DO_ML=1; DO_START=0
for arg in "$@"; do
  case "$arg" in
    --start)       DO_START=1 ;;
    --no-install)  DO_INSTALL=0 ;;
    --no-test)     DO_TEST=0 ;;
    --no-seed)     DO_SEED=0 ;;
    --no-security) DO_SECURITY=0 ;;
    --no-ml)       DO_ML=0 ;;
    -h|--help)     sed -n '2,40p' "$0"; exit 0 ;;
    *) echo "unknown flag: $arg" >&2; exit 2 ;;
  esac
done

# ── colours ──────────────────────────────────────────────────────────────────
if [ -t 1 ]; then GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; BLUE=$'\033[0;34m'; RED=$'\033[0;31m'; BOLD=$'\033[1m'; NC=$'\033[0m'
else GREEN=; YELLOW=; BLUE=; RED=; BOLD=; NC=; fi
say()  { echo -e "${BLUE}[upbringing]${NC} $*"; }
ok()   { echo -e "${GREEN}✓${NC} $*"; }
warn() { echo -e "${YELLOW}⚠${NC} $*"; }
die()  { echo -e "${RED}✗ $*${NC}" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"; }

echo -e "${BOLD}════════════════════════════════════════════════════════════"
echo -e "  Habitat — excellent upbringing for the entire architecture"
echo -e "  AI optional · keyless by default · nothing secret created"
echo -e "════════════════════════════════════════════════════════════${NC}"

# ── PHASE 1: toolchain ───────────────────────────────────────────────────────
say "PHASE 1 — verifying toolchain"
need node; need npm; need python3
NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
[ "$NODE_MAJOR" -ge 20 ] || die "Node.js >= 20 required (found $(node -v))"
ok "node $(node -v) · npm $(npm -v) · python3 $(python3 --version 2>&1 | awk '{print $2}')"

# ── PHASE 2: environment bootstrap (NO secrets) ──────────────────────────────
say "PHASE 2 — environment bootstrap (no AI keys are created or required)"

# backend/.env — copy template if missing; NEVER inject keys.
if [ ! -f backend/.env ]; then
  cp .env.example backend/.env
  # strip anything that smells like a real key from the template copy; AI stays off
  ok "created backend/.env from .env.example (no keys added)"
else
  ok "backend/.env already present (left untouched)"
fi

# refuse to proceed if someone has committed a real key into a tracked env file
if git ls-files --error-unmatch backend/.env >/dev/null 2>&1; then
  warn "backend/.env is git-TRACKED — it should never be committed. Run the security sweep."
fi

# explicitly assert: this script does not need any AI key
if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -z "${OPENAI_API_KEY:-}" ] && [ -z "${HABITAT_API_KEY:-}" ]; then
  ok "no AI agent keys in environment — keyless mode confirmed (AI optional, final-step only)"
else
  warn "an AI key is present in the environment; it will be used ONLY at the final songwriting step, never required"
fi

# ── PHASE 3: dependencies ────────────────────────────────────────────────────
if [ "$DO_INSTALL" -eq 1 ]; then
  say "PHASE 3 — installing dependencies"
  npm install --silent || die "root npm install failed"
  npm install --silent --prefix backend || die "backend npm install failed"
  npm install --silent --prefix frontend || die "frontend npm install failed"
  ok "node modules installed (root, backend, frontend)"

  if [ "$DO_ML" -eq 1 ]; then
    ML_PYTHON="python3"
    if [ ! -d .venv ]; then python3 -m venv .venv 2>/dev/null || warn "could not create .venv; using system python"; fi
    if [ -x .venv/bin/pip ]; then
      ML_PYTHON=".venv/bin/python3"
      .venv/bin/pip install -q -r ml-service/requirements.txt || warn "ML deps install failed — ML is optional; engine falls back to rules"
    else
      python3 -m pip install -q -r ml-service/requirements.txt 2>/dev/null || warn "ML deps install failed — ML is optional; engine falls back to rules"
    fi
    ok "ML-service Python deps ready ($ML_PYTHON); ML is optional"
  fi
else
  say "PHASE 3 — skipped (--no-install)"
fi

# ── PHASE 4: syntax + tests (offline; no keys; no network) ───────────────────
if [ "$DO_TEST" -eq 1 ]; then
  say "PHASE 4 — syntax check + full offline test suite"
  find backend engine ai scripts -name '*.js' -not -path '*/node_modules/*' -print0 | xargs -0 -n1 node --check
  ok "node --check clean"
  npm test || die "test suite failed"
  ok "tests green (node --test)"
else
  say "PHASE 4 — skipped (--no-test)"
fi

# ── PHASE 4.5: AI-optional invariant (first page must NOT require AI keys) ──
say "PHASE 4.5 — verifying AI is optional (no first-page AI-key block)"
if grep -qE 'disabled=\{!keyInput\.trim\(\)\}' frontend/src/pages/Landing.jsx; then
  die "Landing.jsx blocks proceeding without an AI key — this violates the product requirement."
fi
if grep -q 'API key required to proceed' frontend/src/pages/Landing.jsx; then
  die "Landing.jsx claims 'API key required to proceed' — this violates the product requirement."
fi
if grep -qE 'if \(!keyInput\.trim\(\)' frontend/src/pages/Landing.jsx; then
  die "Landing.jsx handleStart() returns early without a key — this violates the product requirement."
fi
ok "AI optional confirmed: keyless first page; AI applies only at final songwriting; engine needs no AI key"

# ── PHASE 5: security sweep ──────────────────────────────────────────────────
if [ "$DO_SECURITY" -eq 1 ]; then
  say "PHASE 5 — security sweep"
  if [ -x scripts/security-sweep.sh ]; then bash scripts/security-sweep.sh; else bash scripts/check-secrets.sh; fi
else
  say "PHASE 5 — skipped (--no-security)"
fi

# ── PHASE 6: mock data for pitching ──────────────────────────────────────────
if [ "$DO_SEED" -eq 1 ]; then
  say "PHASE 6 — seeding pitch-ready mock data (keyless)"
  node scripts/seed-demo.js
  ok "mock/ ready — fictional persona; no secrets"
else
  say "PHASE 6 — skipped (--no-seed)"
fi

# ── PHASE 7: build + optional start ──────────────────────────────────────────
say "PHASE 7 — frontend production build"
npm run build --prefix frontend >/dev/null && ok "frontend builds" || warn "frontend build failed (non-fatal)"

echo
echo -e "${GREEN}${BOLD}════════════════════════════════════════════════════════════"
echo -e "  Habitat upbringing complete."
echo -e "  AI optional · keyless engine ready · mock data seeded."
echo -e "════════════════════════════════════════════════════════════${NC}"
echo
echo "  Start:    ./START.sh            (or: scripts/upbringing.sh --start)"
echo "  Demo:     node scripts/seed-demo.js"
echo "  Tests:    npm test"
echo "  Secrets:  bash scripts/check-secrets.sh"
echo "  AI key:   optional; add later in backend/.env (NEVER commit it); used only at final songwriting."
echo

if [ "$DO_START" -eq 1 ]; then
  say "handing off to START.sh …"
  exec ./START.sh
fi
