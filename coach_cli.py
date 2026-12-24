"""
Local command line front end for generator.py, used by the 'coach' agent of
agentic-shell (https://github.com/BitwiseThought-net/agentic-shell).

Everything is read from and written to the current folder. The agent may run
only this command, so it deliberately offers a few fixed tasks and no way to
pick arbitrary input or output paths.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROFILE = "profile.json"
DRAFT = "profile.draft.json"
DATA = "data"
REPORT = Path("generated") / "job-fit-analysis.md"
SOURCE_SUFFIXES = {".pdf", ".docx", ".txt", ".md", ".json", ".xml"}


def load_env(path=Path(".env")):
    """Settings from .env; real, non-empty environment variables win."""
    env = dict(os.environ)
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                key, value = key.strip(), value.strip().strip('"').strip("'")
                if value and not env.get(key):
                    env[key] = value
    return env


def fail(message):
    print(message, file=sys.stderr)
    sys.exit(1)


def template(name):
    """The user's own copy in this folder, else the bundled default."""
    return str(Path(name).resolve() if Path(name).is_file() else ROOT / "templates" / name)


def run_generator(args, env, capture=False):
    env = {**env, "PYTHONIOENCODING": "utf-8"}
    env.pop("OUTPUT_REPO", None)  # the agent never pushes anywhere
    result = subprocess.run(
        [sys.executable, str(ROOT / "generator.py"), *args], env=env,
        stdout=subprocess.PIPE if capture else None, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0:
        if result.stdout:
            print(result.stdout, file=sys.stderr)
        sys.exit(result.returncode)
    return result.stdout


def require_profile():
    if not Path(PROFILE).is_file():
        fail(f"No {PROFILE} in {Path.cwd()}. Run 'profile' first, or copy your own file there.")


def job_argument(job):
    """A URL, or a supported file inside this folder. Never free text: a mistyped
    file name would otherwise be analyzed as if it were the job description."""
    if urllib.parse.urlparse(job).scheme in ("http", "https"):
        return job
    path = Path(job).resolve()
    if Path.cwd().resolve() not in path.parents or not path.is_file():
        fail(f"'{job}' is not a URL or a file in {Path.cwd()}. Save the posting there, e.g. as job.txt.")
    if path.suffix.lower() not in SOURCE_SUFFIXES or path.name.startswith("."):
        fail(f"Unsupported job file '{job}'. Use one of: {', '.join(sorted(SOURCE_SUFFIXES))}.")
    return str(path)


def build_profile(env):
    """generator.py deletes the documents it reads, so it gets copies."""
    sources = [p for p in Path(DATA).glob("*") if p.is_file() and p.suffix.lower() in SOURCE_SUFFIXES]
    if not sources:
        fail(f"Put your resumes or other documents ({', '.join(sorted(SOURCE_SUFFIXES))}) "
             f"in {Path(DATA).resolve()} first.")
    draft = Path(DRAFT)
    previous = draft.with_suffix(".previous.json")
    if draft.exists():
        os.replace(draft, previous)  # so a leftover draft can't pass for a new one
    with tempfile.TemporaryDirectory() as copies:
        for source in sources:
            shutil.copy2(source, copies)
        run_generator(["--generate", "profile"],
                      {**env, "DATA": copies, "KNOWLEDGE_BASE": PROFILE, "KNOWLEDGE_BASE_DRAFT": DRAFT})
    if not draft.is_file():
        fail("No draft was written. See the messages above.")
    print(f"Wrote {DRAFT}. Check it carefully, then rename it to {PROFILE}. Your documents were kept.")


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        # A Windows pipe may not be able to encode every character.
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    parser = argparse.ArgumentParser(prog="career-coach", description="LLM-Career-Coach tasks for this folder.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("status", help="show which input files are present")
    commands.add_parser("profile", help=f"build {DRAFT} from the documents in {DATA}/")
    for name in ("resume", "cover-letter"):
        sub = commands.add_parser(name, help=f"write {name} files to generated/")
        sub.add_argument("--variants", help="comma-separated, e.g. SDE,SDET")
    analyze = commands.add_parser("analyze", help="rate your fit for a job")
    analyze.add_argument("job", help="URL, or a file in this folder")
    args = parser.parse_args(argv)

    env = load_env()
    if args.command == "status":
        documents = [p.name for p in Path(DATA).glob("*") if p.suffix.lower() in SOURCE_SUFFIXES]
        print(f"Folder: {Path.cwd()}")
        for name in (PROFILE, DRAFT):
            print(f"{name}: {'present' if Path(name).is_file() else 'missing'}")
        print(f"Documents in {DATA}/: {', '.join(sorted(documents)) or 'none'}")
        return
    if not env.get("LITELLM_BASE_URL") or not env.get("LITELLM_API_KEY"):
        fail("Set LITELLM_BASE_URL and LITELLM_API_KEY in this folder's .env (or in the environment).")
    if args.command == "profile":
        build_profile(env)
        return
    require_profile()
    env["KNOWLEDGE_BASE"] = PROFILE
    if args.command == "analyze":
        job = job_argument(args.job)
        env["ANALYSIS_PROMPT_TEMPLATE"] = template("ANALYSIS_PROMPT.template.txt")
        report = run_generator([f"--analyze={job}"], env, capture=True)
        REPORT.parent.mkdir(exist_ok=True)
        REPORT.write_text(report, encoding="utf-8")
        print(report)
        print(f"Saved to {REPORT}")
        return
    if args.variants:
        env["VARIANTS"] = json.dumps([v.strip() for v in args.variants.split(",") if v.strip()])
    env["RESUME_TEMPLATE"] = template("RESUME.template.md")
    target = "resume" if args.command == "resume" else "cover_letter"
    run_generator(["--generate", target], env)


def shell_main(argv=None):
    """Starts agentic-shell in the career folder."""
    parser = argparse.ArgumentParser(prog="career-coach-shell")
    parser.add_argument("folder", nargs="?", default=str(Path.home() / "career-coach"))
    folder = Path(parser.parse_args(argv).folder).expanduser()
    shell = ROOT / "vendor" / "agentic-shell" / "shell.py"
    if not shell.is_file() or not (folder / "agents.json").is_file():
        fail(f"Not set up. Run: python {ROOT / 'install_shell.py'} \"{folder}\"")
    env = dict(os.environ)
    env["PATH"] = str(Path(sys.executable).parent) + os.pathsep + env.get("PATH", "")
    try:
        return subprocess.call([sys.executable, str(shell)], cwd=folder, env=env)
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    main()
