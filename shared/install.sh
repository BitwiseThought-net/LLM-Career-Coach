#!/usr/bin/env bash
# Installs the locked dependencies into a private virtualenv. Each action runs
# this as its own step, without your keys or tokens in the environment.
set -euo pipefail

ACTION_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
lock="$ACTION_ROOT/requirements.lock"

# Shared by the actions in one job, so nothing is installed into the calling
# repository's Python.
key="$(sha256sum "$lock" | cut -c1-12)"
venv="${RUNNER_TEMP:-/tmp}/llm-career-coach-$key"
if [ ! -f "$venv/.ready" ]; then
  "${CC_PYTHON:-python3}" -m venv "$venv"
  # Only exact, hash-checked wheels, so no package build script runs. The
  # variables are removed in case the calling job sets them for every step.
  env -u LITELLM_API_KEY -u LITELLM_BASE_URL -u KNOWLEDGE_BASE_URL_TOKEN -u PROFILE_ENCRYPT_KEY \
    "$venv/bin/pip" install --quiet --disable-pip-version-check \
      --require-hashes --only-binary=:all: -r "$lock"
  touch "$venv/.ready"
fi
echo "venv=$venv" >> "${GITHUB_OUTPUT:-/dev/null}"
