# AGENTS

Canonical policy source:
- `/hdd/sites/whisperspace/AGENTS.md`

Shared helper scripts:
- `${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}`

Mandatory controls for this repo:
1. Read canonical workspace context first:
   - `/hdd/sites/whisperspace/AGENTS.md`
   - `/hdd/sites/whisperspace/PROJECT-OVERVIEW.md`
   - `/hdd/sites/whisperspace/PROJECT-SECURITY.md`
2. Prefer opening Codex from the ecosystem workspace root:
   - `/hdd/sites/whisperspace`
3. Keep local repo notes current:
   - `.codex/PROJECT-HISTORY.md`
   - `.codex/NEXT-STEPS.md`
   - `.codex/AUDIT-LOG.md`
4. At startup and after each commit, run audit status and report unresolved findings:
   - Preferred: `npm run codex:audit:status`
   - Fallback: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/audit-status.sh"`
5. Pre-commit fast checks are default:
   - `git diff --cached --check`
   - audit status
6. Post-commit queues asynchronous commit-scoped Codex review:
   - queue file: `.codex/audits/post-commit-queue.tsv`
   - manual fallback: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/post-commit-review.sh" <commit>`
7. Merge-time blocking gate is required:
   - Preferred: `npm run codex:audit:ci:post-commit-gate`
   - Fallback: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/ci-post-commit-gate.sh"`
   - CI expectation: self-hosted runners should export `WS_SHARED_ROOT=/hdd/sites/whisperspace/codex-shared` before invoking the gate.
8. Run auto-resolution sweep for closed findings when needed:
   - Preferred: `npm run codex:audit:autoresolve`
   - Fallback: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/audit-autoresolve.sh"`
9. Resolve critical/high audit findings before merge.
10. Keep ecosystem guardrails synchronized after shared helper or policy updates:
   - Preferred: `npm run codex:ecosystem:sync`
   - Fallback: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/sync-codex-ecosystem.sh"`
11. Keep this repo README integration-focused and update `/hdd/sites/whisperspace/PROJECT-OVERVIEW.md` whenever contracts, auth expectations, or shared workflow change.
12. Treat scheduled Claude audit cron as set-once + verify:
   - Preferred check: `npm run claude:audit:cron:check`
   - Preferred install/update only when missing or drifted: `npm run claude:audit:cron:install -- 7`
   - Fallback check: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/check-claude-audit-cron.sh"`
   - Fallback install/update: `bash "${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}/install-claude-audit-cron.sh" 7`

Repo-specific note:
- Prefer shared SDK/platform-client paths over repo-local compatibility layers. If builder needs behavior the shared client does not expose yet, fix that upstream in `sdk` when practical instead of creating another local shim.
