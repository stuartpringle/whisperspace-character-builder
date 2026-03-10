#!/usr/bin/env bash
set -euo pipefail

WS_SHARED_ROOT="${WS_SHARED_ROOT:-/hdd/sites/whisperspace/codex-shared}"

bash "${WS_SHARED_ROOT}/ci-post-commit-gate.sh"
