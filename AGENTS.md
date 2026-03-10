# AGENTS

Canonical policy source:
- /hdd/sites/stuartpringle/whisperspace-rules-api/AGENTS.md

Shared helper scripts (single source of truth):
- /hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/

Mandatory controls for this repo (do not skip):
1. Read canonical policy + security context:
   - /hdd/sites/stuartpringle/whisperspace-rules-api/AGENTS.md
   - /hdd/sites/stuartpringle/whisperspace-rules-api/PROJECT-OVERVIEW.md
   - /hdd/sites/stuartpringle/whisperspace-rules-api/PROJECT-SECURITY.md
2. Prefer opening Codex from the ecosystem workspace root when present:
   - `/hdd/sites/whisperspace`
   - Treat this repo as one project within that broader workspace.
3. Keep local repo notes current for handoff/context:
   - `.codex/PROJECT-HISTORY.md`
   - `.codex/NEXT-STEPS.md`
   - `.codex/AUDIT-LOG.md`
4. At startup and after each commit, run audit status and report unresolved findings:
   - Preferred: `npm run codex:audit:status` (if available in this repo).
   - Fallback: `/hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/audit-status.sh`
5. Pre-commit fast checks are default:
   - Always-on lightweight checks: `git diff --cached --check` + audit status.
6. Post-commit queues asynchronous commit-scoped Codex review:
   - Queue file: `.codex/audits/post-commit-queue.tsv`.
   - Manual run fallback: `/hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/post-commit-review.sh <commit>`.
7. Merge-time blocking gate is required:
   - Preferred: `npm run codex:audit:ci:post-commit-gate` (if available).
   - Fallback: `/hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/ci-post-commit-gate.sh`
8. Run auto-resolution sweep for closed findings:
   - Preferred: `npm run codex:audit:autoresolve` (if available in this repo).
   - Fallback: `/hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/audit-autoresolve.sh`
9. Resolve critical/high audit findings before merge.
10. Keep ecosystem guardrails synchronized after helper/policy updates:
   - Preferred: `npm run codex:ecosystem:sync` (from rules-api control repo).
   - Fallback: `/hdd/sites/stuartpringle/whisperspace-rules-api/scripts/sync-codex-ecosystem.sh`
11. Keep this repo README integration-focused and update /hdd/sites/stuartpringle/whisperspace-rules-api/PROJECT-OVERVIEW.md whenever contracts/auth/release workflow/shared behavior changes.
12. Treat scheduled Claude ecosystem audit cron as set-once + verify:
   - Preferred check: `npm run claude:audit:cron:check` (from rules-api control repo).
   - Preferred install/update only when missing or drifted: `npm run claude:audit:cron:install -- 7`.
   - Fallback check: `/hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/check-claude-audit-cron.sh`
   - Fallback install/update: `/hdd/sites/stuartpringle/whisperspace-rules-api/codex-shared/install-claude-audit-cron.sh 7`

Repo-specific additions:
- Keep this section minimal and only add true local exceptions.
