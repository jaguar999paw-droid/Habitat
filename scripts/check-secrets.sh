#!/usr/bin/env bash
# check-secrets.sh — fail if anything that looks like a real credential is about to be committed.
#   scripts/check-secrets.sh            scan tracked files (CI default)
#   scripts/check-secrets.sh --staged   scan staged changes (pre-commit hook)
#   scripts/check-secrets.sh --history  scan every commit (CI, full clone)
# Patterns are deliberately length-bound so short placeholders like "sk-ant-api03-..." do not trip it.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
MODE="${1:-tree}"

PATTERN='sk-ant-[A-Za-z0-9_-]{40,}|sk-[A-Za-z0-9]{40,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----'
EXCLUDES=(':!scripts/check-secrets.sh' ':!package-lock.json' ':!*/package-lock.json' ':!*.pdf' ':!*.jpg' ':!*.png' ':!*.zip')
hits=0

case "$MODE" in
  --staged)  out=$(git diff --cached -U0 --no-color -- . "${EXCLUDES[@]}" | grep -E '^\+[^+]' | grep -E -n "$PATTERN" || true) ;;
  --history) out=""; for c in $(git rev-list --all); do r=$(git grep -InE "$PATTERN" "$c" -- . "${EXCLUDES[@]}" 2>/dev/null | sed -E "s/^([0-9a-f]{8})[0-9a-f]*:/\1:/" || true); [ -n "$r" ] && out+="$r"$'\n'; done ;;
  *)         out=$(git grep -InE "$PATTERN" -- . "${EXCLUDES[@]}" || true) ;;
esac

if [ -n "${out// }" ]; then
  echo "✗ Possible secret(s) found (values hidden):"
  echo "$out" | sed -E "s/($PATTERN)/<redacted>/g" | head -20
  echo; echo "Remove the secret, rotate it if it was ever real, and never commit .env files."
  exit 1
fi
echo "✓ no secrets detected ($MODE)"
