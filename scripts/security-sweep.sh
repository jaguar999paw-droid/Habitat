#!/usr/bin/env bash
#
# security-sweep.sh — find documentation (and any text) that leaks
# architectural logic, secrets, credentials, infrastructure, or personal data.
#
# It REPORTS. Removing/sanitizing is a separate, human-reviewed step
# (see docs/SECURITY_SWEEP.md). Exit code:
#   0 = no findings · 1 = findings printed (review required)
#
# Usage: scripts/security-sweep.sh [root]   (default ~/Habitat)
#
set -uo pipefail

ROOT="${1:-$HOME/Habitat}"
[ -d "$ROOT" ] || { echo "no such dir: $ROOT" >&2; exit 2; }
cd "$ROOT"

if [ -t 1 ]; then RED=$'\033[0;31m'; YEL=$'\033[1;33m'; GRN=$'\033[0;32m'; NC=$'\033[0m'; else RED=; YEL=; GRN=; NC=; fi

# What we scan: documentation + scripts + source text. Skip vendored + VCS + quarantine + binaries.
PRUNE=( -name node_modules -o -name .venv -o -name venv -o -name .git -o -name .archive-docs -o -name dist -o -name __pycache__ -o -name .habitat-sessions )
INCLUDES=( -iname '*.md' -o -iname '*.txt' -o -iname '*.rst' -o -iname '*.adoc' -o -iname '*.sh' -o -iname '*.ps1' -o -iname '*.js' -o -iname '*.ts' -o -iname '*.jsx' -o -iname '*.tsx' -o -iname '*.py' -o -iname '*.json' -o -iname '*.yml' -o -iname '*.yaml' -o -iname '*.env*' -o -iname '*.cfg' -o -iname '*.ini' -o -iname '*.toml' )

find . \( "${PRUNE[@]}" \) -prune -o -type f \( "${INCLUDES[@]}" \) ! -name security-sweep.sh ! -name SECURITY_SWEEP.md ! -name TERMUX_HABITAT_INSPECTION.md -print > /tmp/habitat-sweep-files.$$
FILES="$(cat /tmp/habitat-sweep-files.$$)"; rm -f /tmp/habitat-sweep-files.$$

# ── patterns that indicate leaked SECRETS ────────────────────────────────────
SECRET_RE='sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}|xox[baprs]-[A-Za-z0-9-]{15,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|Bearer [A-Za-z0-9._-]{20,}|(api[_-]?key|secret|token|password|passwd)[[:space:]]*[:=][[:space:]]*["'"'"'][A-Za-z0-9_./+=-]{12,}["'"'"']|https?://[A-Za-z0-9._-]+:[A-Za-z0-9._-]+@'

# ── patterns that indicate ARCHITECTURE / INFRASTRUCTURE / PERSONAL leakage ──
LEAK_RE='GITHUB_API_TOKEN|GITHUB_TOKEN|~/.bashrc|/home/[a-z0-9._-]+|/data/data/com\.termux|192\.168\.[0-9]+\.[0-9]+|10\.[0-9]+\.[0-9]+\.[0-9]+|euplectes-tegus\.ts\.net|ts\.net|BEGIN OPENSSH|ssh-rsa [A-Za-z0-9+/=]+|Internal R&D|CONFIDENTIAL|DO NOT (SHARE|DISTRIBUTE|COMMIT)|password='

echo "════════════════════════════════════════════════════════════"
echo " Habitat security sweep — root: $ROOT"
echo " scanning $(echo "$FILES" | grep -c . ) text files"
echo "════════════════════════════════════════════════════════════"

findings=0

echo; echo "${YEL}── SECRETS${NC}"
if echo "$FILES" | xargs -r grep -InE "$SECRET_RE" 2>/dev/null | sed -E "s#($SECRET_RE)#<REDACTED>#g" | head -40; then :; fi
n=$(echo "$FILES" | xargs -r grep -InE "$SECRET_RE" 2>/dev/null | wc -l); findings=$((findings+n))
[ "$n" -eq 0 ] && echo "${GRN}  none${NC}"

echo; echo "${YEL}── ARCHITECTURE / INFRASTRUCTURE / PERSONAL leakage${NC}"
if echo "$FILES" | xargs -r grep -InE "$LEAK_RE" 2>/dev/null | head -40; then :; fi
n=$(echo "$FILES" | xargs -r grep -InE "$LEAK_RE" 2>/dev/null | wc -l); findings=$((findings+n))
[ "$n" -eq 0 ] && echo "${GRN}  none${NC}"

echo; echo "${YEL}── tracked VCS / environment hygiene${NC}"
hyg=0
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then echo "  tracked .env file above"; hyg=1; fi
  tracked_env=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' || true)
  [ -z "$tracked_env" ] || hyg=1
fi
findings=$((findings+hyg)); [ "$hyg" -eq 0 ] && echo "${GRN}  no tracked .env${NC}"

echo; echo "════════════════════════════════════════════════════════════"
if [ "$findings" -gt 0 ]; then
  echo "${RED}✗ $findings finding(s) — review + sanitize/remove (values shown redacted where matched secret patterns)${NC}"
  exit 1
fi
echo "${GRN}✓ no leaks detected${NC}"
exit 0
