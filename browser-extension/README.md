# Profile Autofill for Job Applications

A Chrome extension that fills job application forms from the `profile.json` in a public GitHub
repository (the layout used by [LLM-Career-Coach](https://github.com/BitwiseThought-net/LLM-Career-Coach)).

## Install
1. Clone this repository (or copy this folder somewhere permanent).
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the `browser-extension` folder.
3. Left-click the extension icon. Under **Settings**, enter your public repo, optionally a private
   repo and token, then click **Load profile**.

## Use
Open an application page, click the icon, choose a variant (GENERIC, SDE, SDET) and press
**Fill this page**. Filled fields are outlined in amber. **Undo** clears them.

- It never presses Submit or Next. On multi-step forms, press Fill again on each step.
- It does not overwrite a field that already has a value.
- It never fills passwords, government IDs, date of birth, demographic or criminal history
  questions, signatures, or reference and emergency contacts.
- Resume and cover letter PDFs come from `generated/` (GENERIC) or `generated/<VARIANT>/`.
  They are generic documents; check they suit the job.
- Profile data is cached. Press **Load profile** again after your repo changes.

## Saving what you type
Press **Fill this page** (on each step of a multi-step form), type the rest, then **Review typed
answers** before you submit. Tick what to keep and press **Save ticked answers**.

| Data type | This device | Private repo | Public repo |
|---|---|---|---|
| Public profile data | on | off | off |
| Private data | on | off | never |
| Other screening answers | on | off | off |
| All job-entered data (log) | off | off | never |

- **Private repo:** the extension refuses to write if GitHub does not report the repo as private.
  It keeps three files:
  - `private_profile.json`: every saved answer, each marked `public_merge`: `yes`, `ask` or `never`.
  - `profile_additions.json`: only the `yes` answers, in `profile.json`'s shape with merge rules.
  - `application_log.json`: the optional log of every field.
- **Public repo:** never committed to the default branch. Answers go in an `application_answers`
  section of `profile.json` through a pull request; the rest of the file is untouched. Existing
  entries are not overwritten.
- **Token:** a fine-grained token limited to these repos, with **Contents** read/write (both) and
  **Pull requests** read/write (public repo). It is stored unencrypted in this browser profile.
- One-off answers (cover letter, "why this company?") start unticked and are not reused.
- Passwords, government IDs, date of birth, demographic questions, checkboxes and references are
  never captured. Custom dropdowns are usually not captured.
- "Save to device" turned off stops new saves; use **Delete saved data on this device** to remove
  old ones. Your settings, token, cached profile and typed Settings answers are still kept locally.

## Merging into profile.json
Give `profile_additions.json` (not the private file) to LLM-Career-Coach or any LLM. With the coach,
**copy** it into the `DATA` folder and run `--generate profile`: it writes a draft for you to review.
The coach deletes source files from `DATA` after using them, so do not put your only copy there.

## What needs your hand
- Custom dropdowns and type-ahead boxes (common on Workday, Ashby, new Greenhouse forms).
- Repeating job or education blocks: click the site's "Add" button for each one first, then Fill.
- Date pickers that require a day, since the profile only has month and year.
- Forms embedded from another site: use **Allow embedded form** in the popup, then Fill.
- Anything listed under "Fill these yourself". The popup also has copy buttons for every value.

## Permissions
`activeTab` and `scripting` (act on the current tab only when you click), `storage`, and access to
`raw.githubusercontent.com` and `api.github.com` to read and, if you choose, write your repos. No analytics, no server.

## Tests
From this folder: `node --test`

## License
Apache-2.0, see [LICENSE](../LICENSE). The icons are excluded: see [NOTICE](../NOTICE).
