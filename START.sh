#!/bin/bash

# ═══════════════════════════════════════════════════════════════════════════
# Habitat — Complete Startup Script
# Starts: ML Service (Python Flask) → Backend (Node.js) → Frontend (Vite)
# ═══════════════════════════════════════════════════════════════════════════

set -e

PROJECT_ROOT="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$PROJECT_ROOT"

echo "════════════════════════════════════════════════════════════════"
echo "🎵 HABITAT — STARTUP SEQUENCE"
echo "════════════════════════════════════════════════════════════════"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# ─────────────────────────────────────────────────────────────────────────────
# PHASE 1: Environment Validation
# ─────────────────────────────────────────────────────────────────────────────
echo -e "${BLUE}[PHASE 1]${NC} Validating environment..."

# Check Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}✗ Node.js not found${NC}"
    exit 1
fi
NODE_VERSION=$(node -v)
echo -e "${GREEN}✓ Node.js${NC} $NODE_VERSION"

# Check Python
if ! command -v python3 &> /dev/null; then
    echo -e "${RED}✗ Python3 not found${NC}"
    exit 1
fi
PYTHON_VERSION=$(python3 --version)
echo -e "${GREEN}✓ Python3${NC} $PYTHON_VERSION"

echo ""

# ─────────────────────────────────────────────────────────────────────────────
# PHASE 2: Dependency Installation
# ─────────────────────────────────────────────────────────────────────────────
echo -e "${BLUE}[PHASE 2]${NC} Installing dependencies..."

# Backend
if [ ! -d "$PROJECT_ROOT/backend/node_modules" ]; then
    echo -e "  Installing ${YELLOW}backend${NC} dependencies..."
    cd "$PROJECT_ROOT/backend"
    npm install --silent
    echo -e "  ${GREEN}✓ Backend dependencies${NC} installed"
fi

# Frontend
if [ ! -d "$PROJECT_ROOT/frontend/node_modules" ]; then
    echo -e "  Installing ${YELLOW}frontend${NC} dependencies..."
    cd "$PROJECT_ROOT/frontend"
    npm install --silent
    echo -e "  ${GREEN}✓ Frontend dependencies${NC} installed"
fi

# ML Service Python dependencies (prefer a venv; only force system install as last resort)
echo -e "  Installing ${YELLOW}ML service${NC} Python dependencies..."
cd "$PROJECT_ROOT/ml-service"
if [ ! -d "$PROJECT_ROOT/.venv" ]; then
    python3 -m venv "$PROJECT_ROOT/.venv" 2>/dev/null || true
fi
if [ -x "$PROJECT_ROOT/.venv/bin/pip" ]; then
    "$PROJECT_ROOT/.venv/bin/pip" install -r requirements.txt -q 2>/dev/null || echo "    (ML deps may already be installed)"
    ML_PYTHON="$PROJECT_ROOT/.venv/bin/python3"
else
    pip3 install -r requirements.txt -q 2>/dev/null || pip3 install -r requirements.txt -q --break-system-packages 2>/dev/null || echo "    (ML deps may already be installed)"
    ML_PYTHON="python3"
fi
echo -e "  ${GREEN}✓ ML service dependencies${NC} ready"

echo ""

# ─────────────────────────────────────────────────────────────────────────────
# PHASE 3: Service Startup
# ─────────────────────────────────────────────────────────────────────────────
echo -e "${BLUE}[PHASE 3]${NC} Starting services..."
echo ""

cd "$PROJECT_ROOT"

# Cleanup on exit: stop services WE started (we do not kill processes already on a port — see pick_port)
cleanup() {
    echo ""
    echo -e "${YELLOW}Shutting down services...${NC}"
    kill $ML_PID 2>/dev/null || true
    kill $BACKEND_PID 2>/dev/null || true
    kill $FRONTEND_PID 2>/dev/null || true
    echo -e "${GREEN}Services stopped.${NC}"
}
trap cleanup EXIT

# ── Ports: env-configurable, auto-pick a free port if the default is taken ────
# A port is unavailable if something is ALREADY LISTENING on it OR we already
# allocated it in this run (services are started after all ports are chosen, so
# we must reserve picks ourselves to avoid e.g. frontend colliding with backend).
# NOTE: not `VAR=$(pick_port ...)` — command substitution would run in a subshell
# and lose the reservation; pick_port assigns the named var in-place instead.
port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null && { exec 3>&- 3<&-; return 0; } || return 1; }
_RESERVED_PORTS=""
port_taken() { port_in_use "$1" || [[ " $_RESERVED_PORTS " == *" $1 "* ]]; }
pick_port() { local var="$1" p="$2"; while port_taken "$p"; do p=$((p + 1)); done; _RESERVED_PORTS="$_RESERVED_PORTS $p"; printf -v "$var" '%s' "$p"; }

pick_port ML_PORT "${ML_PORT:-3002}"
pick_port BACKEND_PORT "${PORT:-${BACKEND_PORT:-3001}}"
pick_port FRONTEND_PORT "${VITE_PORT:-${FRONTEND_PORT:-3000}}"
ML_URL="http://127.0.0.1:${ML_PORT}"
BACKEND_URL="http://127.0.0.1:${BACKEND_PORT}"
FRONTEND_URL="http://127.0.0.1:${FRONTEND_PORT}"
echo -e "  Ports: frontend=${FRONTEND_PORT} backend=${BACKEND_PORT} ml=${ML_PORT}"

# CORS: always allow the EXACT frontend origin we just chose (ports may have shifted),
# preserve any user-provided CORS_ORIGINS, keep safe defaults. Backend rejects unlisted origins.
_DEFAULT_ORIGINS="http://localhost:${FRONTEND_PORT},http://127.0.0.1:${FRONTEND_PORT},http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
if [ -n "${CORS_ORIGINS:-}" ]; then CORS_ORIGINS="${CORS_ORIGINS},${_DEFAULT_ORIGINS}"; else CORS_ORIGINS="${_DEFAULT_ORIGINS}"; fi
export CORS_ORIGINS

# Start ML Service
echo -e "${YELLOW}→${NC} Starting ML Service (port ${ML_PORT})..."
cd "$PROJECT_ROOT/ml-service"
ML_PORT="$ML_PORT" "${ML_PYTHON:-python3}" app.py > /tmp/sci-ml.log 2>&1 &
ML_PID=$!
echo -e "  ${GREEN}ML Service PID: $ML_PID${NC}"

# Wait for ML service to be ready (non-fatal: engine degrades to rules).
# NOTE: sentence-transformers/torch can take a while to import + load on CPU;
# /ml/health returns HTTP 200 with status 'loading' until the model is loaded,
# so we require status "ok" (not just any HTTP 200). Longer, tolerant window.
echo "  Waiting for ML service to initialize..."
ML_READY=0
for i in {1..60}; do
    if curl -s "$ML_URL/ml/health" 2>/dev/null | grep -q '"status":"ok"'; then
        echo -e "  ${GREEN}✓ ML Service ready${NC}"
        ML_READY=1
        break
    fi
    sleep 1
done
[ "$ML_READY" -eq 1 ] || echo -e "  ${RED}✗ ML Service not ready (check /tmp/sci-ml.log) — continuing, engine falls back to rules${NC}"

echo ""

# Start Backend
echo -e "${YELLOW}→${NC} Starting Backend (port ${BACKEND_PORT})..."
cd "$PROJECT_ROOT/backend"
PORT="$BACKEND_PORT" ML_URL="$ML_URL" CORS_ORIGINS="$CORS_ORIGINS" npm start > /tmp/sci-backend.log 2>&1 &
BACKEND_PID=$!
echo -e "  ${GREEN}Backend PID: $BACKEND_PID${NC}"

# Wait for backend to be ready (health-gated)
echo "  Waiting for backend to initialize..."
BACKEND_READY=0
for i in {1..20}; do
    if curl -s "$BACKEND_URL/api/health" > /dev/null 2>&1; then
        HEALTH=$(curl -s "$BACKEND_URL/api/health" | grep -o '"status":"[^"]*"')
        echo -e "  ${GREEN}✓ Backend ready${NC} ($HEALTH)"
        BACKEND_READY=1
        break
    fi
    sleep 1
done
[ "$BACKEND_READY" -eq 1 ] || echo -e "  ${RED}✗ Backend failed to start (check /tmp/sci-backend.log)${NC}"

echo ""

# Start Frontend
echo -e "${YELLOW}→${NC} Starting Frontend (port ${FRONTEND_PORT})..."
cd "$PROJECT_ROOT/frontend"
VITE_PORT="$FRONTEND_PORT" VITE_API_TARGET="$BACKEND_URL" VITE_BACKEND_URL="$BACKEND_URL" npm run dev > /tmp/sci-frontend.log 2>&1 &
FRONTEND_PID=$!
echo -e "  ${GREEN}Frontend PID: $FRONTEND_PID${NC}"

echo ""

# ─────────────────────────────────────────────────────────────────────────────
# PHASE 4: Ready Screen
# ─────────────────────────────────────────────────────────────────────────────
echo "════════════════════════════════════════════════════════════════"
echo -e "${GREEN}✓ ALL SERVICES STARTED${NC}"
echo "════════════════════════════════════════════════════════════════"
echo ""
echo -e "${BLUE}🌐 Frontend${NC}:   ${FRONTEND_URL}"
echo -e "${BLUE}⚙️  Backend${NC}:    ${BACKEND_URL}"
echo -e "${BLUE}🤖 ML Service${NC}: ${ML_URL}"
echo ""
echo "Logs:"
echo -e "  ML Service:  ${YELLOW}tail -f /tmp/sci-ml.log${NC}"
echo -e "  Backend:     ${YELLOW}tail -f /tmp/sci-backend.log${NC}"
echo -e "  Frontend:    ${YELLOW}tail -f /tmp/sci-frontend.log${NC}"
echo ""
echo "Press Ctrl+C to stop all services."
echo "════════════════════════════════════════════════════════════════"
echo ""

# Keep script running
wait
