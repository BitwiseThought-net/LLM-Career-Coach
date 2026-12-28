#!/usr/bin/env bash
# Encrypt or decrypt a profile file. Settings come from the environment or tools/.env;
# without PROFILE_ENCRYPT_KEY you are asked for the key.
#
#   tools/profile-crypt.sh encrypt profile.json [profile.crypt] [-a ALGORITHM] [-f]
#   tools/profile-crypt.sh decrypt profile.crypt [profile.json] [-f]
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python=""
for candidate in "$root/.venv/bin/python" python3 python; do
  if "$candidate" -c 'import cryptography' >/dev/null 2>&1; then python="$candidate"; break; fi
done
if [ -z "$python" ]; then
  echo "Error: Python with 'cryptography' is needed: pip install -r $root/requirements.txt" >&2
  exit 1
fi
case "${1:-}" in
  encrypt|decrypt) exec "$python" "$root/profile_crypt.py" "$@" ;;
  *) sed -n '2,6s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" >&2; exit 2 ;;
esac
