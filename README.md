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


GitHub Actions that generate resumes, cover letters and a profile README from a
`profile.json` knowledge base kept in **your** repository, using your own LiteLLM/Ollama server.

**You need your own LiteLLM server** that the workflow runner can reach. No model is included.

## Usage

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

The same tasks are also available as separate actions, for example
`BitwiseThought-net/LLM-Career-Coach/generate-resume@v1`:

| Action | Writes |
|---|---|
| `generate-resume` | `generated/`: pdf, docx, txt, md, json per variant |
| `generate-coverletter` | `generated/`: pdf, docx, txt per variant |
| `generate-readme` | `README.md` |
| `analyze-job-fit` | A report in the run summary (`report` output) |
| `generate-profile` | An updated `profile.json` from documents in `data/` |

The actions only write files into the workspace. Your workflow decides whether to commit them,
open a pull request, or upload them.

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
2. **Add `profile.json`** at its root. Everything is generated from this file.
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

    cp tools/.env.template tools/.env    # then fill in your URL and key
    ./tools/getModels.sh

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

All actions: `litellm-base-url`, `litellm-api-key` (both required), `litellm-model`,
`litellm-max-tokens`, `ollama-num-ctx`, `litellm-timeout`, `litellm-keep-alive`,
`knowledge-base` (path or URL, default `profile.json`), `knowledge-base-token`, `preflight`,
`working-directory`, `python-version`. Each `action.yml` lists the rest.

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
