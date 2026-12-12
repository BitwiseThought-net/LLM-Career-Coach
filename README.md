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
3. Under Settings > Secrets and variables > Actions, add the secrets `LITELLM_BASE_URL` and
   `LITELLM_API_KEY`. Optional variables: `LITELLM_MODEL`, `CAREER_COACH_RUNNER`.
4. Under Settings > Actions > General, enable "Allow GitHub Actions to create and approve pull requests".
5. Run **Generate files** from the Actions tab.

GitHub-hosted runners must be able to reach your LiteLLM URL. If it is only on your LAN, set
`CAREER_COACH_RUNNER=self-hosted`. Do not attach a self-hosted runner to a public repository
without restricting which workflows and contributors can use it.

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
