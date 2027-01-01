"""
Finds, encrypts and decrypts the profile knowledge base.

An encrypted file is a small JSON envelope. The key is a passphrase, stretched
with PBKDF2-SHA256, so the same file opens here and in the browser extension.

    python profile_crypt.py encrypt profile.json            -> profile.crypt
    python profile_crypt.py decrypt profile.crypt           -> profile.json
    python profile_crypt.py verify profile.data             -> says only whether it is readable
"""
import argparse
import base64
import getpass
import hashlib
import hmac
import json
import os
import sys
from pathlib import Path

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

FORMAT = "llm-career-coach/encrypted"
DEFAULT_ALGORITHM = "AES-256-GCM"
# Every entry must also work in the browser's WebCrypto (which has no AES-192 or ChaCha20).
ALGORITHMS = {"AES-256-GCM": 32, "AES-128-GCM": 16, "AES-256-CBC-HMAC-SHA256": 64}
ITERATIONS = 600_000
MIN_KEY_LENGTH = 16
REQUIRED_SECTIONS = ("personal_info", "education", "skills", "work_experience")
DEFAULT_PATHS = ("profile.data", "profile.crypt", "profile.json")
ENV_FILE = Path(__file__).resolve().parent / "tools" / ".env"


def resolve_profile_path(value=None) -> str:
    """
    The profile to use. A leading "/" means the root of the profile repository
    (the current directory) unless that file really exists on this machine.
    Blank: the first of DEFAULT_PATHS that exists, else profile.data.
    """
    value = (value or "").strip()
    if value.startswith(("http://", "https://")):
        return value
    if value:
        if value.startswith("/") and not Path(value).exists():
            return value.lstrip("/")
        return value
    return next((p for p in DEFAULT_PATHS if Path(p).is_file()), DEFAULT_PATHS[0])


def normalize_algorithm(name=None) -> str:
    name = (name or DEFAULT_ALGORITHM).strip().upper().replace("_", "-")
    if name not in ALGORITHMS:
        raise ValueError(f"Unknown encryption algorithm {name!r}. Use one of: {', '.join(ALGORITHMS)}.")
    return name


def check_key(key: str) -> str:
    if len(key or "") < MIN_KEY_LENGTH:
        raise ValueError(f"The encryption key must be at least {MIN_KEY_LENGTH} characters "
                         "(for example the output of: openssl rand -base64 32).")
    return key


def encryption_settings(env=None):
    """(algorithm, key) if new profile data should be encrypted, else None."""
    env = os.environ if env is None else env
    if (env.get("PROFILE_ENCRYPT") or "true").strip().lower() in ("false", "0", "no"):
        return None
    key = env.get("PROFILE_ENCRYPT_KEY") or ""
    if not key:
        print("::warning::PROFILE_ENCRYPT is on but PROFILE_ENCRYPT_KEY is not set, "
              "so the profile is NOT encrypted.", file=sys.stderr)
        return None
    # A bad algorithm or key is an error: never fall back to plain text by mistake.
    return normalize_algorithm(env.get("PROFILE_ENCRYPT_ALGORITHM")), check_key(key)


def read_envelope(text: str):
    """The envelope if `text` is an encrypted file, else None."""
    try:
        data = json.loads(text)
    except ValueError:
        return None
    return data if isinstance(data, dict) and data.get("format") == FORMAT else None


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def _derive(key: str, salt: bytes, iterations: int, algorithm: str) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", key.encode("utf-8"), salt, iterations, ALGORITHMS[algorithm])


def _header(e: dict) -> bytes:
    """The envelope fields that are authenticated along with the data."""
    return "|".join(str(e[k]) for k in ("format", "version", "algorithm", "kdf", "iterations", "salt", "iv")).encode()


def encrypt(text: str, key: str, algorithm=None) -> str:
    algorithm = normalize_algorithm(algorithm)
    check_key(key)
    cbc = "CBC" in algorithm
    salt, iv = os.urandom(16), os.urandom(16 if cbc else 12)
    envelope = {"format": FORMAT, "version": 1, "algorithm": algorithm, "kdf": "PBKDF2-SHA256",
                "iterations": ITERATIONS, "salt": _b64(salt), "iv": _b64(iv)}
    material = _derive(key, salt, ITERATIONS, algorithm)
    data = text.encode("utf-8")
    if cbc:
        padder = padding.PKCS7(128).padder()
        encryptor = Cipher(algorithms.AES(material[:32]), modes.CBC(iv)).encryptor()
        envelope["ciphertext"] = _b64(encryptor.update(padder.update(data) + padder.finalize()) + encryptor.finalize())
        signed = _header(envelope) + b"|" + envelope["ciphertext"].encode()
        envelope["mac"] = _b64(hmac.new(material[32:], signed, hashlib.sha256).digest())
    else:
        envelope["ciphertext"] = _b64(AESGCM(material).encrypt(iv, data, _header(envelope)))
    return json.dumps(envelope, indent=2) + "\n"


def decrypt(text: str, key: str) -> str:
    envelope = read_envelope(text)
    if envelope is None:
        raise ValueError("This is not an encrypted profile file.")
    if not key:
        raise ValueError("The profile is encrypted: set PROFILE_ENCRYPT_KEY.")
    wrong = ValueError("Could not decrypt: wrong key, or the file is damaged.")
    try:
        algorithm = normalize_algorithm(envelope["algorithm"])
        iterations = int(envelope["iterations"])
        if envelope["version"] != 1 or not 100_000 <= iterations <= 10_000_000:
            raise ValueError("Unsupported encrypted file version or iteration count.")
        salt, iv, data = (base64.b64decode(envelope[k]) for k in ("salt", "iv", "ciphertext"))
        material = _derive(key, salt, iterations, algorithm)
        if "CBC" in algorithm:
            signed = _header(envelope) + b"|" + envelope["ciphertext"].encode()
            if not hmac.compare_digest(hmac.new(material[32:], signed, hashlib.sha256).digest(),
                                       base64.b64decode(envelope["mac"])):
                raise wrong
            decryptor = Cipher(algorithms.AES(material[:32]), modes.CBC(iv)).decryptor()
            unpadder = padding.PKCS7(128).unpadder()
            plain = unpadder.update(decryptor.update(data) + decryptor.finalize()) + unpadder.finalize()
        else:
            plain = AESGCM(material).decrypt(iv, data, _header(envelope))
    except InvalidTag as e:
        raise wrong from e
    except KeyError as e:
        raise ValueError(f"The encrypted file is missing {e}.") from e
    return plain.decode("utf-8")


def loads_profile(text: str, key=None):
    """Parses a profile, encrypted or not."""
    if read_envelope(text) is not None:
        text = decrypt(text, os.environ.get("PROFILE_ENCRYPT_KEY") if key is None else key)
    return json.loads(text)


def dumps_profile(data: dict) -> str:
    """Serializes a profile, encrypted when the settings ask for it."""
    text = json.dumps(data, indent=2)
    settings = encryption_settings()
    return encrypt(text, settings[1], settings[0]) if settings else text


def encrypt_in_place(path: str) -> bool:
    """
    Encrypts the profile file where it is, if the settings ask for it. Returns
    True when the file changed. A file already in the wanted algorithm is left
    alone, so that a new IV does not create a change on every run.
    """
    settings = encryption_settings()
    file = Path(path)
    if not settings or not file.is_file():
        return False
    algorithm, key = settings
    text = file.read_text(encoding="utf-8")
    envelope = read_envelope(text)
    if envelope is not None:
        plain = decrypt(text, key)  # also proves the key is the right one
        if envelope["algorithm"] == algorithm:
            return False
    else:
        json.loads(text)
        plain = text
    file.write_text(encrypt(plain, key, algorithm), encoding="utf-8")
    return True


def find_problem(path: str, key: str, require_encrypted: bool = True):
    """
    Why the profile at `path` is not readable, or None if it is. The messages
    go to logs that may be public, so they are fixed text: never the key, the
    profile, or the text of an exception (which can quote either).
    """
    try:
        text = Path(path).read_text(encoding="utf-8-sig")
    except (OSError, UnicodeError):
        return "The profile is missing or is not UTF-8 text."
    if read_envelope(text) is None:
        if require_encrypted:
            return "The profile is not encrypted."
    else:
        if not key:
            return "The profile is encrypted, but PROFILE_ENCRYPT_KEY is not set."
        try:
            text = decrypt(text, key)
        except Exception:
            return "Could not decrypt the profile: wrong key, or the file is damaged or unsupported."
    try:
        profile = json.loads(text)
    except Exception:
        return "The profile is not valid JSON."
    if not isinstance(profile, dict) or any(name not in profile for name in REQUIRED_SECTIONS):
        return f"The profile lacks a required section ({', '.join(REQUIRED_SECTIONS)})."
    return None


def _read_env_file(path: Path) -> dict:
    values = {}
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            name, sep, value = line.strip().partition("=")
            if sep and not name.startswith("#"):
                values[name.strip()] = value.strip().strip("\"'")
    return values


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Encrypt or decrypt a profile file.")
    parser.add_argument("action", choices=["encrypt", "decrypt", "encrypt-in-place", "resolve", "verify"])
    parser.add_argument("input", nargs="?")
    parser.add_argument("output", nargs="?")
    parser.add_argument("-a", "--algorithm", help=f"default {DEFAULT_ALGORITHM}; {', '.join(ALGORITHMS)}")
    parser.add_argument("-f", "--force", action="store_true", help="overwrite an existing output file")
    args = parser.parse_args(argv)
    try:
        if args.action == "resolve":
            print(resolve_profile_path(args.input))
            return 0
        if args.action == "encrypt-in-place":
            path = resolve_profile_path(args.input)
            print(path if encrypt_in_place(path) else "")
            return 0
        if args.action == "verify":
            path = resolve_profile_path(args.input)
            shown = " ".join(path.split())  # keeps the log line a single command
            env = {**_read_env_file(ENV_FILE), **{k: v for k, v in os.environ.items() if v}}
            require = env.get("PROFILE_ENCRYPT", "true").strip().lower() not in ("false", "0", "no")
            problem = find_problem(path, env.get("PROFILE_ENCRYPT_KEY", ""), require)
            if problem:
                print(f"::error::{shown}: {problem}")
                return 1
            print(f"{shown} is readable.")
            return 0
        if not args.input:
            parser.error("an input file is required")
        source = Path(args.input)
        target = Path(args.output) if args.output else source.with_suffix(
            ".crypt" if args.action == "encrypt" else ".json")
        if target.exists() and not args.force:
            raise ValueError(f"{target} already exists. Use --force to overwrite it.")
        # The key is never a command-line argument, where other users could see it.
        env = {**_read_env_file(ENV_FILE), **{k: v for k, v in os.environ.items() if v}}
        key = env.get("PROFILE_ENCRYPT_KEY") or getpass.getpass("Encryption key: ")
        text = source.read_text(encoding="utf-8-sig")
        if args.action == "encrypt":
            if read_envelope(text) is not None:
                raise ValueError(f"{source} is already encrypted.")
            json.loads(text)
            result = encrypt(text, key, args.algorithm or env.get("PROFILE_ENCRYPT_ALGORITHM"))
        else:
            result = decrypt(text, key)
        with open(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w",
                  encoding="utf-8", newline="") as handle:
            handle.write(result)
        print(f"Wrote {target}")
        return 0
    except (OSError, ValueError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
