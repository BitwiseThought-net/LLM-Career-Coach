#!/usr/bin/env bash
# Encrypt or decrypt a profile file. Settings come from the environment or tools/.env;
# without PROFILE_ENCRYPT_KEY you are asked for the key.
#
#   tools/profile-crypt.sh encrypt profile.json [profile.crypt] [-a ALGORITHM] [-f]
#   tools/profile-crypt.sh decrypt profile.crypt [profile.json] [-f]
#
# The first run installs whatever is missing.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
venv="$root/.venv-profile-crypt"

case "${1:-}" in
  encrypt|decrypt) ;;
  *) sed -n '2,6s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" >&2; exit 2 ;;
esac

new_enough() { "$1" -c 'import sys; sys.exit(sys.version_info < (3, 10))' >/dev/null 2>&1; }
ready() { "$1" -c 'import cryptography' >/dev/null 2>&1 && new_enough "$1"; }

find_python() {
  local candidate
  for candidate in python3 python python3.13 python3.12 python3.11 python3.10 \
      /opt/homebrew/bin/python3 /usr/local/bin/python3; do
    if new_enough "$candidate"; then echo "$candidate"; return 0; fi
  done
  return 1
}

as_root() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }

install_python() {
  echo "Installing Python (you may be asked for your password)..." >&2
  if command -v brew >/dev/null; then brew install python
  elif command -v apt-get >/dev/null; then as_root apt-get update && as_root apt-get install -y python3 python3-venv
  elif command -v dnf >/dev/null; then as_root dnf install -y python3
  elif command -v pacman >/dev/null; then as_root pacman -S --noconfirm python
  elif command -v apk >/dev/null; then as_root apk add python3
  else echo "Error: no supported package manager found to install Python." >&2; return 1
  fi >&2
}

venv_python() {
  if [ -x "$venv/Scripts/python.exe" ]; then echo "$venv/Scripts/python.exe"; else echo "$venv/bin/python"; fi
}

python=""
for candidate in "$(venv_python)" "$root/.venv/bin/python" python3 python; do
  if ready "$candidate"; then python="$candidate"; break; fi
done

if [ -z "$python" ]; then
  base="$(find_python)" || { install_python; base="$(find_python)"; } ||
    { echo "Error: Python 3.10 or later could not be installed automatically." >&2; exit 1; }
  echo "First run: installing dependencies into $venv ..." >&2
  if ! "$base" -m venv --clear "$venv" >&2; then
    # Debian and Ubuntu ship the venv module separately.
    command -v apt-get >/dev/null && as_root apt-get install -y python3-venv >&2
    "$base" -m venv --clear "$venv" >&2
  fi
  python="$(venv_python)"
  "$python" -m pip install --quiet --disable-pip-version-check \
    --require-hashes --only-binary=:all: -r "$root/requirements.lock" >&2
fi

exec "$python" "$root/profile_crypt.py" "$@"
