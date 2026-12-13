# LLM-Career-Coach

[![Secret scan](https://github.com/BitwiseThought-net/LLM-Career-Coach/actions/workflows/secret-scan.yml/badge.svg)](https://github.com/BitwiseThought-net/LLM-Career-Coach/actions/workflows/secret-scan.yml)
[![Tests](https://github.com/BitwiseThought-net/LLM-Career-Coach/actions/workflows/tests.yml/badge.svg)](https://github.com/BitwiseThought-net/LLM-Career-Coach/actions/workflows/tests.yml)
[![Coverage](https://raw.githubusercontent.com/BitwiseThought-net/LLM-Career-Coach/main/badges/coverage-badge.svg)](https://github.com/BitwiseThought-net/LLM-Career-Coach/actions/workflows/tests.yml)
[![Tests Passing](https://raw.githubusercontent.com/BitwiseThought-net/LLM-Career-Coach/main/badges/tests-badge.svg)](https://github.com/BitwiseThought-net/LLM-Career-Coach/actions/workflows/tests.yml)
<br>
[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-lightgrey)](LICENSE.md)
[![Release](https://img.shields.io/github/v/release/BitwiseThought-net/LLM-Career-Coach)](https://github.com/BitwiseThought-net/LLM-Career-Coach/releases)
[![Sponsor on Ko-fi](https://img.shields.io/badge/sponsor-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/bitwisethought)
[![Buy Me a Coffee](https://img.shields.io/badge/sponsor-Buy%20Me%20a%20Coffee-ffdd00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/bitwisethought)

Turn one file, `profile.json`, into tailored job application documents with your own
LiteLLM/Ollama server:

- **[Create your `profile.json`](#create-your-profilejson)** from the resumes and other documents you already have.
- **Generate resumes and cover letters**, in several [variants](#variants-and-file-names), and a GitHub profile README.
- **[Analyze a job description](#analyze-a-job-description)** against your profile: fit score, matched and missing qualifications.
- **Close the gaps**: the analysis suggests online resources for each missing skill, preferring free ones.

Run it as GitHub Actions in your own repository, or on your own computer.

**You need your own LiteLLM server.** No model is included.

## Contents

- [Create your profile.json](#create-your-profilejson)
- [Set up your profile repository](#set-up-your-profile-repository)
- [Analyze a job description](#analyze-a-job-description)
- [Actions](#actions)
- [Variants and file names](#variants-and-file-names)
- [Setting your values securely](#setting-your-values-securely)
- [Troubleshooting long model requests](#troubleshooting-long-model-requests)
- [Templates](#templates)
- [Inputs](#inputs)
- [Run on your own computer](#run-on-your-own-computer)
- [Privacy](#privacy)

## Create your profile.json

`profile.json` is your knowledge base. The model is told to use only what is in it, so check it
carefully: mistakes there end up in your documents.

### 1. Start from this example

Save it as `profile.json` and replace the sample values with your own, including at least one
real job. These are the sections the generators need.

<!-- starter-profile -->
```json
{
  "meta": {
    "output_rules": {
      "never_fabricate": "Do not invent skills, employers, dates, degrees, certifications or metrics.",
      "never_use_em_dash": "Never use the em dash character."
    }
  },
  "personal_info": {
    "full_name": "Jane Doe",
    "email": "jane@example.com"
  },
  "summary_variants": {
    "SDE": "Software engineer with five years of experience building web services."
  },
  "skills": {
    "Languages": ["Python", "TypeScript"],
    "Tools": ["Git", "Docker"]
  },
  "work_experience": [
    {
      "company": "Example Co",
      "title_by_variant": { "SDE": "Software Engineer" },
      "start_date": "2021-03",
      "end_date": "Present",
      "bullets": [
        { "id": "example_api", "text": "Built the billing API used by every product team." }
      ]
    }
  ],
  "education": [
    {
      "degree": "Bachelor of Science in Computer Science",
      "institution": "Example University",
      "graduation date": "2020"
    }
  ],
  "cover_letter_building_blocks": {
    "generic_fallback_template": "Dear Hiring Manager, I am applying for the [ROLE TITLE] role at [COMPANY]."
  }
}
```

`summary_variants.SDE` is required, because it is the fallback for variants without their own
summary. The README generator also uses it.

### 2. Let the builder add the rest

The profile builder reads your documents (`.pdf`, `.docx`, `.txt`, `.md`, `.json` or `.xml`)
and adds what it finds, following the shape of the file you started. PDFs must contain
selectable text, not scanned images.

**Do this on your own computer**, so your source documents never reach GitHub.
[Set up the local tool](#run-on-your-own-computer), then in a folder holding your `profile.json`:

    mkdir data
    cp ~/Documents/my-old-resume.pdf data/     # use copies: the builder deletes what it reads
    DATA=data KNOWLEDGE_BASE=profile.json KNOWLEDGE_BASE_DRAFT=profile.draft.json \
      python "$CAREER_COACH/generator.py" --generate profile

Compare `profile.draft.json` with `profile.json`. When it is right, replace `profile.json` with
it. Do the same whenever you have new information.

You can run the builder without step 1, but the draft may lack fields listed above, and the
generators stop with an error until you add them.

<details>
<summary>Running the builder as an action (private repositories only)</summary>

Documents committed to a public repository stay in its history, even if deleted later. In a
**private** repository, put them in `data/` and use:

```yaml
name: Build profile
on: workflow_dispatch
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false
      - uses: BitwiseThought-net/LLM-Career-Coach/generate-profile@v1
        with:
          litellm-base-url: ${{ secrets.LITELLM_BASE_URL }}
          litellm-api-key: ${{ secrets.LITELLM_API_KEY }}
          litellm-model: ${{ vars.LITELLM_MODEL }}
          data-folder: data
          draft-output: profile.draft.json
      - uses: actions/upload-artifact@v6
        with:
          name: profile-draft
          path: profile.draft.json
```

Download the `profile-draft` artifact from the run, review it, and commit it as `profile.json`.
The action removes the files it read from the runner only, not from your repository.

</details>

## Set up your profile repository

Your profile repository is the one named after you: `CLIENT_USERNAME/CLIENT_USERNAME`. GitHub
shows its `README.md` on your profile page if the repository is public.
Replace `CLIENT_USERNAME` below with your GitHub username.

The files to copy are in [`examples/client/`](examples/client):

| Example file | Put it in your repository at | Needed |
|---|---|---|
| [`.github/workflows/generate-files.yml`](examples/client/.github/workflows/generate-files.yml) | `.github/workflows/generate-files.yml` | Yes |
| [`README.template.md`](examples/client/README.template.md) | `README.template.md` | No, only to change the layout |
| [`RESUME.template.md`](examples/client/RESUME.template.md) | `RESUME.template.md` | No, only to change the layout |

1. **Create the profile repository**, if you do not have one, with the same name as your username.
2. **Add `profile.json`** at its root. Everything is generated from this file. If you do not
   have one yet, see [Create your profile.json](#create-your-profilejson).
3. **Copy the example files.** This clones both repositories side by side and copies all three,
   replacing any files of the same name:

       git clone https://github.com/BitwiseThought-net/LLM-Career-Coach.git
       git clone https://github.com/CLIENT_USERNAME/CLIENT_USERNAME.git
       cp -r LLM-Career-Coach/examples/client/. CLIENT_USERNAME/

4. **Edit two lines** in your copy of `generate-files.yml`:
   - `VARIANTS`: the resume variants to generate. The example has
     `'["GENERIC", "SDE", "SDET"]'`. Use names that match your `profile.json`.
   - `email-tag`: the example has `BitwiseThought-net-LLM-Career-Coach`. Change it to your own tag, or delete the
     line to use your email address unchanged.
5. **Commit and push** to `main`:

       cd CLIENT_USERNAME
       git add .github README.template.md RESUME.template.md profile.json
       git commit -m "Add Career Coach workflow"
       git push

6. **Add your secrets**, `LITELLM_BASE_URL` and `LITELLM_API_KEY`, as described in
   [Setting your values securely](#setting-your-values-securely).
7. **Allow pull requests:** under **Settings > Actions > General**, enable
   "Allow GitHub Actions to create and approve pull requests".
8. **Run it:** open the **Actions** tab, choose **Generate files**, then **Run workflow**.
   The run started by your first push may have failed if the secrets were not set yet.
9. **Review and merge** the pull request. It contains `generated/` (resumes and cover letters)
   and `README.md`. Your profile page does not change until you merge.

The merged `README.md` **replaces your existing one**, so keep a copy of anything you wrote by hand.

GitHub-hosted runners must be able to reach your LiteLLM URL. If it is only on your LAN, set the
`CAREER_COACH_RUNNER` variable to `self-hosted`. Do not attach a self-hosted runner to a public
repository without restricting which workflows and contributors can use it.

## Analyze a job description

The analysis compares a job description with your `profile.json` and reports:

- a fit score, one for each list when the posting separates (say) required and preferred;
- a summary, and the qualifications you match and lack;
- **online resources to upskill** for each missing qualification, such as official docs, courses,
  tutorials and books. It prefers free ones and marks them **(Free)**.

The scores and suggestions are a model's judgment. Check that links exist and that a resource
marked free really is.

The job description can be a URL, a file (`.pdf`, `.docx`, `.txt`, `.md`, `.json`, `.xml`) or
pasted text. Some job sites need a login or JavaScript. Paste the text for those.

### On your own computer (private)

[Set up the local tool](#run-on-your-own-computer), then in the folder with your `profile.json`:

    KNOWLEDGE_BASE=profile.json \
    ANALYSIS_PROMPT_TEMPLATE="$CAREER_COACH/templates/ANALYSIS_PROMPT.template.txt" \
      python "$CAREER_COACH/generator.py" --analyze "job.pdf" > job-fit.md

### As an action

Add `.github/workflows/analyze-job-fit.yml` to your repository:

```yaml
name: Analyze job fit
on:
  workflow_dispatch:
    inputs:
      job:
        description: Job posting URL or text
        required: true
permissions:
  contents: read
jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false
      - uses: BitwiseThought-net/LLM-Career-Coach/analyze-job-fit@v1
        with:
          litellm-base-url: ${{ secrets.LITELLM_BASE_URL }}
          litellm-api-key: ${{ secrets.LITELLM_API_KEY }}
          litellm-model: ${{ vars.LITELLM_MODEL }}
          litellm-timeout: '3000'
          job-description: ${{ inputs.job }}
```

Choose **Actions > Analyze job fit > Run workflow**. The report appears in the run summary.
**In a public repository, anyone can read the report and the job you entered.**

## Actions

Use the root action and choose a `task`:

```yaml
- uses: actions/checkout@v5
- uses: BitwiseThought-net/LLM-Career-Coach@v1
  with:
    task: resume   # resume, coverletter, readme, analyze or profile
    litellm-base-url: ${{ secrets.LITELLM_BASE_URL }}
    litellm-api-key: ${{ secrets.LITELLM_API_KEY }}
    litellm-model: ${{ vars.LITELLM_MODEL }}
```

Each task is also a separate action, such as `BitwiseThought-net/LLM-Career-Coach/generate-resume@v1`:

| Action | `task` | Result |
|---|---|---|
| `generate-resume` | `resume` | pdf, docx, txt, md and json per variant, in `generated/` |
| `generate-coverletter` | `coverletter` | pdf, docx and txt per variant, in `generated/` |
| `generate-readme` | `readme` | `README.md` |
| `analyze-job-fit` | `analyze` | A report in the run summary, and its path in the `report` output |
| `generate-profile` | `profile` | A new or updated profile from the documents in `data/` |

The actions only write files on the runner. Your workflow decides whether to open a pull
request, commit or upload them. Before calling the model, each action checks that your proxy is
reachable and accepts the key, and warns if it does not list the model. A reply that fails
validation is requested once more.

## Variants and file names

A variant is a version of your resume and cover letter aimed at a kind of role. Name them with
`variants`, a JSON array such as `'["SDE", "SDET", "Product Manager"]'`. The default is
`["SDE", "SDET"]`. In `profile.json`, each variant can have:

- `summary_variants.<variant>`: its summary.
- `title_by_variant.<variant>` on each job: the title shown. Without it, the first title is used.
- `variant_settings.<variant>.skills_heading`: the heading of the skills section.
- `variant_settings.<variant>.job_acronym`: what appears in file names. Set it to `""` for a
  general resume with no suffix or subfolder.

The model writes every variant from the same facts. Cover letters start from
`cover_letter_building_blocks.generic_fallback_template`.

A job bullet whose `id` ends in `_alt` or `_variant` is left out of generated resumes.

`naming-template` sets file paths below the output folder. The actions' default for resumes is
`<{JobAcronym}/>{FirstName} {LastName} Resume< ({JobAcronym})>.{Extension}`. A part in `< >`
disappears when its value is empty. Placeholders: `{FirstName}`, `{LastName}`, `{Email}`,
`{JobAcronym}`, `{Extension}` and `{datetime.now}` (also `{datetime.now.year}`, `.month`, `.day`).

### Certifications

Items in an optional `certifications` list appear under Education, newest first:

```json
"certifications": [
  { "name": "Practical GitHub Actions", "issuer": "LinkedIn Learning",
    "type": "Certificate of Completion", "issue_date": "2026-11-08" }
]
```

`name` and `issuer` are required. Set `include_in_resume_education` or
`include_in_readme_education` to `false` to leave one out.

## Setting your values securely

Replace `CLIENT_USERNAME` with your GitHub username.
For a repository other than your profile repository, replace the second `CLIENT_USERNAME` with its name.

**Never type a key, token or private URL into a workflow file, `profile.json` or a template.**
Store it as a secret and refer to it by name.

### Secrets

Open `https://github.com/CLIENT_USERNAME/CLIENT_USERNAME/settings/secrets/actions`,
choose **New repository secret**, enter the name and value, then choose **Add secret**.

| Secret name | Action input | Needed | Value |
|---|---|---|---|
| `LITELLM_BASE_URL` | `litellm-base-url` | Always | Base URL of your LiteLLM proxy, without `/v1`. Use `https://` if it is reached over the internet. |
| `LITELLM_API_KEY` | `litellm-api-key` | Always | A key that your proxy accepts. |
| `KNOWLEDGE_BASE_URL_TOKEN` | `knowledge-base-token` | Only for a private `knowledge-base` URL | A fine-grained token limited to that one repository, with read-only **Contents** access. |

GitHub does not show a secret again after you save it. To change one, update it with a new value.

With the [GitHub CLI](https://cli.github.com), you can do the same. Each command prompts for the
value, which keeps it out of your shell history:

    gh secret set LITELLM_BASE_URL --repo CLIENT_USERNAME/CLIENT_USERNAME
    gh secret set LITELLM_API_KEY --repo CLIENT_USERNAME/CLIENT_USERNAME

### Variables (not sensitive)

Open `https://github.com/CLIENT_USERNAME/CLIENT_USERNAME/settings/variables/actions`
and choose **New repository variable**. Variables are readable as plain text, so do not put
secrets here.

| Variable name | Used for | Default |
|---|---|---|
| `LITELLM_MODEL` | `litellm-model` | `qwen3.8:latest` |
| `CAREER_COACH_RUNNER` | The job's `runs-on` | `ubuntu-latest` |

### Choosing a model

Set `LITELLM_MODEL` to a model your proxy serves, such as `llama3.3`. A repository **variable** is
the right place, because a model name is not sensitive. The example workflow also reads a secret
of that name if no variable is set. Left unset, the actions use `qwen3.8:latest`.

To list the models your key can use, from a clone of this repository:

    cd tools
    cp .env.template .env    # then fill in your URL and key
    ./getModels.sh

`tools/.env` is ignored by git. Do not commit it.

### Passing values to the actions

Saving a secret or variable does nothing until the workflow passes it to a step. The
[example workflow](examples/client/.github/workflows/generate-files.yml) already passes
`LITELLM_BASE_URL`, `LITELLM_API_KEY`, `LITELLM_MODEL` and `CAREER_COACH_RUNNER`.
For anything else, add a line under `with:` in **each** step that needs it:

```yaml
        with:
          litellm-base-url: ${{ secrets.LITELLM_BASE_URL }}
          litellm-api-key: ${{ secrets.LITELLM_API_KEY }}
          knowledge-base: ${{ vars.KNOWLEDGE_BASE }}                      # optional
          knowledge-base-token: ${{ secrets.KNOWLEDGE_BASE_URL_TOKEN }}   # optional
```

### Protecting the key

- Give this workflow its own key instead of your LiteLLM master key. If your proxy has
  virtual keys enabled, limit the key to the model you use. You can then revoke it on its own.
- If a key or token may have leaked, revoke it first, then save the replacement as the secret.
- GitHub masks secret values in logs, but not the contents of `profile.json` or model output.

## Troubleshooting long model requests

Each completion is a single request that returns nothing until the model has finished. A local
model can take many minutes, and every hop between the runner and the model has its own limit.
All of them must allow for the slowest request.

| Error in the step log | Likely cause | Fix |
|---|---|---|
| `Request timed out` | The model took longer than `litellm-timeout` (default 550 seconds). | Raise `litellm-timeout` **and** the proxy limits below. |
| `LiteLLM returned an error (HTTP 504)` | A reverse proxy gave up waiting. | Raise the proxy's read timeout. |
| `Connection error` after about 4 minutes per attempt | An idle connection from a GitHub-hosted runner was probably dropped. | Use a current `@v1`, which sends TCP keepalives. |

A failed request is tried three times in all, so a step that times out runs for about three
times `litellm-timeout`. For example, about 28 minutes at the default of 550.

### 1. Nginx Proxy Manager

Under **Hosts > Proxy Hosts**, edit your LiteLLM host, open the **Advanced** tab (a gear icon in
some versions), and add the following to the custom Nginx configuration. If these directives are
already there, change their values instead of adding them twice.

```nginx
proxy_connect_timeout 600s;
proxy_send_timeout    3600s;
proxy_read_timeout    3600s;
send_timeout          3600s;
client_max_body_size  100M;
```

Save the host. `proxy_read_timeout` is the important one here. A value of `600s` cuts off any
reply that takes longer than 10 minutes, whatever `litellm-timeout` says.

### 2. Your workflow

Add `litellm-timeout` under `with:` in **each** generate step:

```yaml
        with:
          litellm-base-url: ${{ secrets.LITELLM_BASE_URL }}
          litellm-api-key: ${{ secrets.LITELLM_API_KEY }}
          litellm-timeout: '3000'
```

Keep it lower than the proxy's read timeout. A job on a GitHub-hosted runner also ends after
6 hours at most.

### 3. LiteLLM

If your LiteLLM `config.yaml` sets a request timeout, make it at least as large, then restart
LiteLLM:

```yaml
litellm_settings:
  request_timeout: 3000
```

### 4. Run again and measure

Start a new run from the **Actions** tab. Your Ollama logs show how long each request takes.
Use that to lower the timeouts, leaving a comfortable margin.

If requests are still too slow, try a smaller or faster model with `LITELLM_MODEL`, and check the
quality of its output. Lowering `litellm-max-tokens` also limits generation time, but can cut a
document short.

## Templates

| Action | `template` blank | `template` set |
|---|---|---|
| resume | `RESUME.template.md` in your repo, else [bundled](templates/RESUME.template.md) | must exist, or the step fails |
| README | `README.template.md` in your repo, else [bundled](templates/README.template.md) | must exist, or the step fails |
| job fit | `ANALYSIS_PROMPT.template.txt` in your repo, else [bundled](templates/ANALYSIS_PROMPT.template.txt) | must exist, or the step fails |

Cover letters use `cover_letter_building_blocks.generic_fallback_template` from `profile.json`.

## Inputs

Inputs for every action:

| Input | Default | Meaning |
|---|---|---|
| `litellm-base-url` | required | Your proxy's URL, without `/v1` |
| `litellm-api-key` | required | A key for your proxy |
| `litellm-model` | `qwen3.8:latest` | Model name |
| `litellm-max-tokens` | `10000` | Maximum output tokens per call |
| `ollama-num-ctx` | `16384` | Ollama context window |
| `litellm-timeout` | `550` | Seconds to wait for a reply |
| `litellm-keep-alive` | `30m` | How long Ollama keeps the model loaded |
| `knowledge-base` | `profile.json` | Path or URL of your profile |
| `knowledge-base-token` | none | Token for a private profile URL |
| `preflight` | `true` | Check the proxy first |
| `working-directory` | `.` | Folder holding your files |
| `python-version` | `3.12` | Python used to run the tool |

Task inputs (the root action accepts all of them, plus `task`):

| Input | Tasks | Default |
|---|---|---|
| `variants` | resume, cover letter | `["SDE", "SDET"]` |
| `output-folder` | resume, cover letter | `generated` |
| `naming-template` | resume, cover letter | see [file names](#variants-and-file-names) |
| `template` | resume, README, analyze | your copy, else bundled |
| `output` | README | `README.md` |
| `email-tag` | README | none; adds `+tag` to the email link |
| `job-description` | analyze | required |
| `data-folder` | profile | `data` |
| `draft-output` | profile | `profile.json` (overwrites it) |

## Run on your own computer

You need Git, Python 3.10 or later and a Unix-like shell (macOS, Linux or WSL).

    git clone https://github.com/BitwiseThought-net/LLM-Career-Coach.git
    cd LLM-Career-Coach
    python3 -m venv .venv && . .venv/bin/activate
    pip install --require-hashes -r requirements.lock
    cp tools/.env.template tools/.env    # fill in your URL and key
    set -a; . tools/.env; set +a
    export CAREER_COACH="$PWD"

Then change to the folder with your `profile.json`. Settings are environment variables: add
`LITELLM_MODEL` or `LITELLM_TIMEOUT` to `tools/.env` if you need them. To generate documents:

    export KNOWLEDGE_BASE=profile.json
    RESUME_TEMPLATE="$CAREER_COACH/templates/RESUME.template.md" \
      python "$CAREER_COACH/generator.py" --generate resume,cover_letter

For the README, use `--generate readme` with `README_TEMPLATE`. It overwrites `README.md`.
Always pass `--generate` or `--analyze`; with neither, the tool tries to generate everything.

Settings are named like the inputs: `VARIANTS`, `OUTPUT_FOLDER`, `RESUME_NAMING_TEMPLATE`,
`COVERLETTER_NAMING_TEMPLATE`, `EMAIL_TAG_ADDRESS`, `KNOWLEDGE_BASE_URL_TOKEN`.
These are available only when running locally:

- `CHECK_DOCX_PAGES=true` checks Word files for blank pages. It needs LibreOffice.
- `OUTPUT_REPO` (a Git URL) writes documents into a clone of that repository, commits and pushes.
  Related: `OUTPUT_REPO_BRANCH`, `OUTPUT_REPO_USER`, `OUTPUT_REPO_TOKEN`,
  `OUTPUT_REPO_AUTHOR_NAME`, `OUTPUT_REPO_AUTHOR_EMAIL`, `OUTPUT_REPO_COMMIT_MESSAGE`,
  `OUTPUT_REPO_CLONE_DIR` and `OUTPUT_REPO_PUSH=false`. Set the author name and email yourself.

## Privacy

In a public repository, generated files, run logs and artifacts are visible to others, and
failed model output is printed to the log. It can contain anything in `profile.json`.

## Releasing

Client workflows use `@v1`. This repository must be public for another account to use it.

    git tag -f v1 && git push -f origin v1

## Development

    pip install -r requirements-test.txt
    pytest --testmon-noselect

### Dependencies

The actions install the exact versions in `requirements.lock` and check their hashes. After
changing `requirements.txt`, or to take updates, regenerate it with
[uv](https://docs.astral.sh/uv/). Set the date about two weeks back, so that very new releases
are left out:

    uv pip compile requirements.txt --universal --python-version 3.10 \
      --generate-hashes --exclude-newer YYYY-MM-DD --upgrade -o requirements.lock

## License

[Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International](LICENSE.md)
(CC BY-NC-SA 4.0).
