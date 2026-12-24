import json
from pathlib import Path

import pytest

import coach_cli


@pytest.fixture
def folder(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("LITELLM_BASE_URL", "http://127.0.0.1:1")
    monkeypatch.setenv("LITELLM_API_KEY", "k")
    return tmp_path


@pytest.fixture
def calls(monkeypatch):
    seen = []

    def fake(args, env, capture=False):
        seen.append((args, env))
        if args == ["--generate", "profile"]:
            assert [p.name for p in Path(env["DATA"]).iterdir()] == ["cv.txt"]
            next(Path(env["DATA"]).iterdir()).unlink()  # the real builder deletes its sources
            Path(env["KNOWLEDGE_BASE_DRAFT"]).write_text("{}")
        return "report"

    monkeypatch.setattr(coach_cli, "run_generator", fake)
    return seen


def test_profile_keeps_the_original_documents(folder, calls):
    (folder / "data").mkdir()
    (folder / "data" / "cv.txt").write_text("cv")
    coach_cli.main(["profile"])
    assert (folder / "data" / "cv.txt").read_text() == "cv"
    assert (folder / "profile.draft.json").is_file()


def test_resume_and_cover_letter(folder, calls):
    (folder / "profile.json").write_text("{}")
    coach_cli.main(["resume", "--variants", "SDE, QA"])
    coach_cli.main(["cover-letter"])
    assert calls[0][0] == ["--generate", "resume"]
    assert json.loads(calls[0][1]["VARIANTS"]) == ["SDE", "QA"]
    assert calls[1][0] == ["--generate", "cover_letter"]


def test_analyze_saves_the_report(folder, calls):
    (folder / "profile.json").write_text("{}")
    (folder / "job.txt").write_text("job")
    coach_cli.main(["analyze", "job.txt"])
    assert (folder / "generated" / "job-fit-analysis.md").read_text() == "report"


@pytest.mark.parametrize("job", ["missing.txt", ".env", "../outside.txt"])
def test_analyze_rejects_other_input(folder, calls, job):
    (folder / "profile.json").write_text("{}")
    (folder / ".env").write_text("SECRET=1")
    with pytest.raises(SystemExit):
        coach_cli.main(["analyze", job])
    assert not calls


def test_env_file_does_not_override_the_environment(folder, monkeypatch):
    monkeypatch.delenv("LITELLM_MODEL", raising=False)
    (folder / ".env").write_text('LITELLM_API_KEY=file\nLITELLM_MODEL="m"\n')
    env = coach_cli.load_env()
    assert (env["LITELLM_API_KEY"], env["LITELLM_MODEL"]) == ("k", "m")
