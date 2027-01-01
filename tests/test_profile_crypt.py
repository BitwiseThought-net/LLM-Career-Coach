"""Encryption of the profile, and finding it."""
import json

import pytest

import generator
import profile_crypt

KEY = "correct horse battery staple"
PROFILE = {"personal_info": {"full_name": "A Person"}, "application_answers": {"answers": {"salary": 1}}}


@pytest.fixture(autouse=True)
def fast_and_clean(monkeypatch, tmp_path):
    monkeypatch.setattr(profile_crypt, "ITERATIONS", 100_000)
    for name in ("PROFILE_ENCRYPT", "PROFILE_ENCRYPT_ALGORITHM", "PROFILE_ENCRYPT_KEY"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.chdir(tmp_path)


@pytest.mark.parametrize("algorithm", profile_crypt.ALGORITHMS)
def test_round_trip_and_tampering(algorithm):
    sealed = profile_crypt.encrypt('{"a": "é"}', KEY, algorithm)
    assert "é" not in sealed
    assert profile_crypt.decrypt(sealed, KEY) == '{"a": "é"}'
    with pytest.raises(ValueError, match="wrong key"):
        profile_crypt.decrypt(sealed, KEY + "x")
    changed = json.loads(sealed)
    changed["iterations"] += 1
    with pytest.raises(ValueError):
        profile_crypt.decrypt(json.dumps(changed), KEY)


def test_settings(monkeypatch):
    assert profile_crypt.encryption_settings({}) is None
    assert profile_crypt.encryption_settings({"PROFILE_ENCRYPT": "false", "PROFILE_ENCRYPT_KEY": KEY}) is None
    assert profile_crypt.encryption_settings({"PROFILE_ENCRYPT_KEY": KEY}) == ("AES-256-GCM", KEY)
    for bad in ({"PROFILE_ENCRYPT_KEY": "short"}, {"PROFILE_ENCRYPT_KEY": KEY, "PROFILE_ENCRYPT_ALGORITHM": "ROT13"}):
        with pytest.raises(ValueError):
            profile_crypt.encryption_settings(bad)


def test_resolve_path(tmp_path):
    assert profile_crypt.resolve_profile_path("") == "profile.data"
    (tmp_path / "profile.json").write_text("{}")
    assert profile_crypt.resolve_profile_path(None) == "profile.json"
    (tmp_path / "profile.data").write_text("{}")
    assert profile_crypt.resolve_profile_path("") == "profile.data"
    assert profile_crypt.resolve_profile_path("/me/kb.crypt") == "me/kb.crypt"


def test_encrypt_in_place_is_stable_and_loadable(monkeypatch, tmp_path):
    path = tmp_path / "profile.data"
    path.write_text(json.dumps(PROFILE))
    assert profile_crypt.encrypt_in_place(str(path)) is False  # no key
    monkeypatch.setenv("PROFILE_ENCRYPT_KEY", KEY)
    assert profile_crypt.encrypt_in_place(str(path)) is True
    sealed = path.read_text()
    assert profile_crypt.encrypt_in_place(str(path)) is False
    assert path.read_text() == sealed
    loaded = generator.load_knowledge_base(str(path))
    assert loaded["personal_info"]["full_name"] == "A Person"
    assert "application_answers" not in loaded


def test_command_line(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(profile_crypt, "ENV_FILE", tmp_path / "none")
    monkeypatch.setenv("PROFILE_ENCRYPT_KEY", KEY)
    (tmp_path / "profile.json").write_text(json.dumps(PROFILE))
    assert profile_crypt.main(["encrypt", "profile.json"]) == 0
    assert profile_crypt.main(["decrypt", "profile.crypt"]) == 1  # would overwrite
    assert profile_crypt.main(["decrypt", "profile.crypt", "out.json"]) == 0
    assert json.loads((tmp_path / "out.json").read_text()) == PROFILE
    assert "already exists" in capsys.readouterr().err


READABLE = {name: "private text" for name in profile_crypt.REQUIRED_SECTIONS}


@pytest.mark.parametrize("content, key, encrypt, expected", [
    (profile_crypt.encrypt(json.dumps(READABLE), KEY), KEY, "true", None),
    (json.dumps(READABLE), "", "false", None),
    (json.dumps(READABLE), KEY, "true", "not encrypted"),
    (profile_crypt.encrypt(json.dumps(READABLE), KEY), "", "true", "is not set"),
    (profile_crypt.encrypt(json.dumps(READABLE), KEY), KEY + "x", "true", "Could not decrypt"),
    (profile_crypt.encrypt("private text", KEY), KEY, "true", "not valid JSON"),
    (profile_crypt.encrypt('["private text"]', KEY), KEY, "true", "required section"),
    (profile_crypt.encrypt('{"skills": "private text"}', KEY), KEY, "true", "required section"),
    (None, KEY, "true", "missing"),
])
def test_verify_says_only_whether_it_is_readable(monkeypatch, tmp_path, capsys, content, key, encrypt, expected):
    monkeypatch.setattr(profile_crypt, "ENV_FILE", tmp_path / "no.env")
    if content is not None:
        (tmp_path / "profile.data").write_text(content)
    monkeypatch.setenv("PROFILE_ENCRYPT", encrypt)
    monkeypatch.setenv("PROFILE_ENCRYPT_KEY", key)
    assert profile_crypt.main(["verify"]) == (1 if expected else 0)
    output = capsys.readouterr()
    assert (expected or "is readable") in output.out
    assert KEY not in output.out + output.err
    assert "private text" not in output.out + output.err
