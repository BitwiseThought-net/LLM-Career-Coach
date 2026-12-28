#!/usr/bin/env bash
# Shared runner for every action in this repository. Configured only through
# environment variables set by the calling action.yml (never by pasting inputs
# into shell code).
set -euo pipefail

ACTION_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
: "${CC_TARGET:?No task given. Use resume, coverletter, readme, analyze or profile.}"

# The root action passes the task name and one shared naming-template input.
[ "$CC_TARGET" != "coverletter" ] || CC_TARGET=cover_letter
case "$CC_TARGET" in
  resume|cover_letter|readme|analyze|profile) ;;
  *) echo "::error::Unknown task '$CC_TARGET'. Use resume, coverletter, readme, analyze or profile."; exit 1 ;;
esac
default_name() { printf '<{JobAcronym}/>{FirstName} {LastName} %s< ({JobAcronym})>.{Extension}' "$1"; }
case "$CC_TARGET" in
  resume) export RESUME_NAMING_TEMPLATE="${CC_NAMING_TEMPLATE:-${RESUME_NAMING_TEMPLATE:-$(default_name Resume)}}" ;;
  cover_letter) export COVERLETTER_NAMING_TEMPLATE="${CC_NAMING_TEMPLATE:-${COVERLETTER_NAMING_TEMPLATE:-$(default_name 'Cover Letter')}}" ;;
esac

# An input left blank must fall back to generator.py's default, not become "".
for name in LITELLM_MODEL LITELLM_MAX_TOKENS OLLAMA_NUM_CTX LITELLM_TIMEOUT \
            LITELLM_KEEP_ALIVE VARIANTS OUTPUT_FOLDER KNOWLEDGE_BASE \
            KNOWLEDGE_BASE_URL_TOKEN README_OUTPUT EMAIL_TAG_ADDRESS \
            RESUME_NAMING_TEMPLATE COVERLETTER_NAMING_TEMPLATE \
            PROFILE_ENCRYPT PROFILE_ENCRYPT_ALGORITHM PROFILE_ENCRYPT_KEY KNOWLEDGE_BASE_DRAFT; do
  [ -n "${!name:-}" ] || unset "$name"
done
# Committing is the calling workflow's job, so never push from inside an action.
unset OUTPUT_REPO

if [ -z "${LITELLM_BASE_URL:-}" ] || [ -z "${LITELLM_API_KEY:-}" ]; then
  echo "::error::litellm-base-url and litellm-api-key are required (are the secrets set in THIS repository?)."
  exit 1
fi
# Keep the bare hostname out of public logs too (GitHub only masks the full secret).
host="${LITELLM_BASE_URL#*://}"; host="${host%%/*}"; host="${host%%:*}"
if [ -n "$host" ] && [ "$host" != "localhost" ]; then echo "::add-mask::$host"; fi

# Template lookup: an explicit path must exist; otherwise prefer the calling
# repository's copy and fall back to the one bundled here.
resolve_template() { # <env var for generator.py> <file name> <explicit path>
  local var="$1" name="$2" explicit="$3"
  if [ -n "$explicit" ]; then
    if [ ! -f "$explicit" ]; then
      echo "::error::Template '$explicit' does not exist in $(pwd). Did you check out the repository?"
      exit 1
    fi
    export "$var=$explicit"
  elif [ -f "$name" ]; then
    export "$var=$name"
  else
    echo "::notice::No $name in this repository; using the default bundled with LLM-Career-Coach."
    export "$var=$ACTION_ROOT/templates/$name"
  fi
}

case "$CC_TARGET" in
  resume)  resolve_template RESUME_TEMPLATE RESUME.template.md "${CC_TEMPLATE:-}" ;;
  readme)  resolve_template README_TEMPLATE README.template.md "${CC_TEMPLATE:-}" ;;
  analyze) resolve_template ANALYSIS_PROMPT_TEMPLATE ANALYSIS_PROMPT.template.txt "${CC_TEMPLATE:-}" ;;
esac

venv="${CC_VENV:?CC_VENV must be set by the action (see shared/install.sh)}"

# generator.py defaults to data/profile.json; the actions look in the repository root.
KNOWLEDGE_BASE="$("$venv/bin/python" "$ACTION_ROOT/profile_crypt.py" resolve "${KNOWLEDGE_BASE:-}")"
export KNOWLEDGE_BASE
# An updated profile goes back over the same file, or to profile.data for a URL.
case "$KNOWLEDGE_BASE" in
  http://*|https://*) export KNOWLEDGE_BASE_DRAFT="${KNOWLEDGE_BASE_DRAFT:-profile.data}" ;;
  *) export KNOWLEDGE_BASE_DRAFT="${KNOWLEDGE_BASE_DRAFT:-$KNOWLEDGE_BASE}" ;;
esac

# Fail fast, with the real cause, if the LLM proxy cannot be used.
if [ "${CC_PREFLIGHT:-true}" != "false" ]; then
  rc=0
  status=$(curl -sS -m 15 -o /dev/null -w '%{http_code}' \
    -H "Authorization: Bearer ${LITELLM_API_KEY}" \
    "${LITELLM_BASE_URL%/}/v1/models" 2>/dev/null) || rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "::error::Cannot reach LiteLLM (curl exit code $rc). 6=DNS, 7=refused, 28=timeout, 35/60=TLS."
    exit 1
  fi
  case "$status" in
    2??)
      echo "LiteLLM is reachable (HTTP $status)."
      # A warning, not an error: a proxy with wildcard routes accepts unlisted names.
      model="${LITELLM_MODEL:-qwen3.8:latest}"
      echo "Model: $model"
      listed=$(curl -sS -m 15 -H "Authorization: Bearer ${LITELLM_API_KEY}" \
        "${LITELLM_BASE_URL%/}/v1/models" 2>/dev/null) || listed=""
      if [ -n "$listed" ] && ! printf '%s' "$listed" | "$venv/bin/python" -c \
          'import json,sys; sys.exit(sys.argv[1] not in [m["id"] for m in json.load(sys.stdin)["data"]])' \
          "$model" 2>/dev/null; then
        echo "::warning::Model '$model' is not in your proxy's model list. Set the LITELLM_MODEL variable (or the litellm-model input)."
      fi
      ;;
    401|403) echo "::error::LiteLLM rejected the API key (HTTP $status)."; exit 1 ;;
    *) echo "::error::LiteLLM answered /v1/models with HTTP $status."; exit 1 ;;
  esac
fi

run() { "$venv/bin/python" "$ACTION_ROOT/generator.py" "$@"; }

case "$CC_TARGET" in
  resume)       run --generate resume ;;
  cover_letter) run --generate cover_letter ;;
  readme)       run --generate readme ;;
  profile)      run --generate profile ;;
  analyze)
    if [ -z "${CC_JOB_DESCRIPTION:-}" ]; then
      echo "::error::job-description is empty."
      exit 1
    fi
    report="${RUNNER_TEMP:-/tmp}/job-fit-analysis.md"
    run --analyze="$CC_JOB_DESCRIPTION" | tee "$report"
    cat "$report" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
    echo "report=$report" >> "${GITHUB_OUTPUT:-/dev/null}"
    ;;
  *) echo "::error::Unknown target '$CC_TARGET'"; exit 1 ;;
esac
