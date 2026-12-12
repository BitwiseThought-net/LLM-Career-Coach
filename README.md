# LLM-Career-Coach

GitHub Actions that generate resumes, cover letters and a profile README from a
`profile.json` knowledge base kept in **your** repository, using your own LiteLLM/Ollama server.

| Action | Writes |
|---|---|
| `generate-resume` | `generated/`: pdf, docx, txt, md, json per variant |
| `generate-coverletter` | `generated/`: pdf, docx, txt per variant |
| `generate-readme` | `README.md` |
| `analyze-job-fit` | A report in the run summary (`report` output) |
| `generate-profile` | An updated `profile.json` from documents in `data/` |

The actions only write files into the workspace. Your workflow decides whether to commit them,
open a pull request, or upload them.

## Set up a client repository

1. Add `profile.json` at the repository root.
2. Copy [`examples/client/`](examples/client) into it: the workflow and, optionally, the two templates.
3. Add your values as described in [Setting your values securely](#setting-your-values-securely).
4. Under Settings > Actions > General, enable "Allow GitHub Actions to create and approve pull requests".
5. Run **Generate files** from the Actions tab.

GitHub-hosted runners must be able to reach your LiteLLM URL. If it is only on your LAN, set
`CAREER_COACH_RUNNER=self-hosted`. Do not attach a self-hosted runner to a public repository
without restricting which workflows and contributors can use it.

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
| `LITELLM_MODEL` | `litellm-model` | `qwen3.6:latest` |
| `CAREER_COACH_RUNNER` | The job's `runs-on` | `ubuntu-latest` |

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
