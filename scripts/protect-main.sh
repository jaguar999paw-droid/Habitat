#!/usr/bin/env bash
# One-time maintainer setup: protect `main` and turn on GitHub's built-in safety nets.
# Requires: gh CLI authenticated as the repo owner.   Usage: scripts/protect-main.sh owner/repo
set -euo pipefail
REPO="${1:?usage: protect-main.sh owner/repo}"

# 1) Branch protection: PRs only, CODEOWNER review, green CI, no force-push, linear history.
gh api -X PUT "repos/$REPO/branches/main/protection" --input - <<JSON
{
  "required_status_checks": { "strict": true, "contexts": ["Tests", "Frontend build", "Secret scan"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 1, "require_code_owner_reviews": true, "dismiss_stale_reviews": true },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON

# 2) Secret scanning + push protection (public repos), Dependabot alerts, squash-only merges.
gh api -X PATCH "repos/$REPO" --input - <<JSON
{
  "security_and_analysis": {
    "secret_scanning": { "status": "enabled" },
    "secret_scanning_push_protection": { "status": "enabled" }
  },
  "allow_squash_merge": true, "allow_merge_commit": false, "allow_rebase_merge": false,
  "delete_branch_on_merge": true, "has_discussions": true
}
JSON
gh api -X PUT "repos/$REPO/vulnerability-alerts" >/dev/null

echo "Done. Manual (UI-only) step: Settings -> Actions -> General -> 'Fork pull request workflows'"
echo "  -> select 'Require approval for all outside collaborators'. Also: Settings -> Code security -> enable"
echo "  'Private vulnerability reporting'."
