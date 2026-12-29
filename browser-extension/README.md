# Profile Autofill for Job Applications

A Chrome extension that fills job application forms from the profile in a public GitHub
repository (the layout used by [LLM-Career-Coach](https://github.com/BitwiseThought-net/LLM-Career-Coach)).

## Install
1. Clone this repository (or copy this folder somewhere permanent).
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the `browser-extension` folder.
3. Left-click the extension icon. Under **Settings**, enter your repo (and, if your profile is
   encrypted, the key), then click **Load profile**.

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

## The profile file
The extension reads **Profile file** from Settings, or else `profile.data`, `profile.crypt` or
`profile.json`. Encrypted files use the format of `profile_crypt.py`; enter the same key as your
`PROFILE_ENCRYPT_KEY`. The algorithm is read from the file, and the selector sets it for what the
extension writes.

## Saving what you type
Press **Fill this page**, type the rest, then **Review typed answers** before you submit. Tick
what to keep and press **Save ticked answers**. What happens then depends on Settings:

- **Remember them on this device** (on by default).
- **Update the profile file with a pull request** (off by default). Answers go in an
  `application_answers` section that the generator never sends to a model. Nothing is committed to
  the default branch. An encrypted file stays encrypted. **A plain file is public, so salary,
  address, contact details, work authorization and similar answers are left out of it.**
- **Download the new data** (nothing by default): application data (every field you typed on the
  page), profile data (the ticked answers, shaped like `profile.json`), or both. Downloads are
  `.crypt` files when a key is set, else `.json`.

The token is a fine-grained token limited to your profile repository, with **Contents** and
**Pull requests** read/write. The token, the key and the decrypted profile are stored unencrypted in
your browser profile, so use this only on a computer you trust. Passwords, government IDs, date of
birth, demographic questions, consent and agreement boxes, and references are never captured.

**What is read:** text fields, text areas and rich text boxes, drop-downs (single, multiple and
custom), radio buttons, checkboxes and switches. A group of checkboxes is saved as one answer.
Saved answers are filled back into everything except custom drop-downs and rich text boxes, which
are listed under "Fill these yourself". On custom widgets, press **Fill this page** before you
answer so that your clicks are noticed.

## What needs your hand
- Custom dropdowns and type-ahead boxes (common on Workday, Ashby, new Greenhouse forms).
- Repeating job or education blocks: click the site's "Add" button for each one first, then Fill.
- Date pickers that require a day, since the profile only has month and year.
- Forms embedded from another site: use **Allow embedded form** in the popup, then Fill.
- Anything listed under "Fill these yourself". The popup also has copy buttons for every value.

## Permissions
`activeTab` and `scripting` (act on the current tab only when you click), `storage`, and access to
`raw.githubusercontent.com` and `api.github.com` to read and, if you choose, propose changes to your repo. No analytics, no server.

## Tests
From this folder: `node --test`

## License
Apache-2.0, see [LICENSE](../LICENSE). The icons are excluded: see [NOTICE](../NOTICE).
