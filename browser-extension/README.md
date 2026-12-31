# Profile Autofill for Job Applications

A Chrome extension that fills job application forms from a profile file, on this computer or in
a public GitHub repository (the layout used by [LLM-Career-Coach](https://github.com/BitwiseThought-net/LLM-Career-Coach)).

For how to use every feature, see [HELP.md](HELP.md).

## Install
1. Clone this repository (or copy this folder somewhere permanent).
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the `browser-extension` folder.
3. Left-click the extension icon. Read what it collects, press **I agree** and choose a passphrase (or continue without one)
   (see **Privacy and security**).
4. Under **Settings**, choose your profile file (below), enter the
   key if you use encryption, then click **Load profile**.

The page actions are at the top of the popup; settings are below them.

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
Choose one of two in Settings:

- **Local profile file.** **Open existing file…** or **Create new file…**. The file dialog needs a
  tab, so from the popup these buttons first open Settings in one. Chrome does not give extensions
  file paths, so you pick the file instead of typing its path, and only its name is shown. Chrome
  may ask you to allow access again after a restart; choose to allow it on every visit. If the
  file is empty or missing, an empty profile is written to it. **Create new file…** replaces the
  contents of a file you pick, so use **Open existing file…** for your current profile. If a
  missing file cannot be recreated, use
  **Create new file…**. Resume and cover letter PDFs are not attached in this mode.
- **Remote repo profile file.** Enter the repository and, if you like, the file path (otherwise
  `profile.data`, `profile.crypt` or `profile.json`). If the file is not there, **Load profile**
  opens a pull request that creates an empty one (`profile.data` unless you gave a path). This
  needs a token; the file is on the default branch once you merge.

**Encryption** settings apply to both. Encrypted files use the format of `profile_crypt.py`; enter
the same key as your `PROFILE_ENCRYPT_KEY`. The algorithm is read from the file, and the selector
sets it for what the extension writes.

**Encrypt the profile data file** is ticked by default: with a key, anything the extension writes to
the profile file is encrypted, even if the file was plain before, and so are downloads. Untick it
to write plain text; the algorithm and key fields are then hidden. An encrypted file becomes plain
at the next write. **For a repo file that means your profile is published, and stays in the
repo's history.** To load an encrypted file, the box must be ticked and the key entered.

## Saving what you type
Press **Fill this page**, type the rest, then **Review typed answers** before you submit. Tick
what to keep and press **Save ticked answers**. What happens then depends on Settings:

- **Remember them on this device** (on by default).
- **Add new answers to the profile file** (off by default). Answers go in an
  `application_answers` section that the generator never sends to a model. A local file is written
  directly. A repo file is changed by pull request, never on the default branch.
- **Include private answers in pull requests**: salary, address, contact details, work
  authorization and similar answers. Until you choose, it is ticked when the file is written
  encrypted and unticked when it is plain. **In a plain file in a public repo, anyone can read
  them, and they stay in its history.**
- **Download the new data** (nothing by default): application data (every field you typed on the
  page), profile data (the ticked answers, shaped like `profile.json`), or both. Downloads are
  `.crypt` files when encryption is on, else `.json`.

The token is a fine-grained token limited to your profile repository, with **Contents** and
**Pull requests** read/write. Passwords, government IDs, date of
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

## Privacy and security
Nothing is read or collected until you press **I agree**. The passphrase is optional; without one,
what the extension stores is not encrypted. With one, everything stored (token, key, profile,
settings and saved answers) is encrypted with AES-256-GCM under your passphrase (PBKDF2-SHA256,
600,000 rounds); the one exception is Chrome's reference to your chosen local file. You enter it once per browser session; **Lock now** forgets it sooner. The
passphrase is not stored and cannot be recovered: **I forgot it** erases everything. Answers typed
on earlier steps of a form are held in memory only. Downloads and a local profile file are
separate files, protected only if you encrypt them.

## Permissions
`activeTab` and `scripting` (act on the current tab only when you click), `storage`, and access to
`raw.githubusercontent.com` and `api.github.com` to read and, if you choose, propose changes to your repo. No analytics, no server.

## Tests
From this folder: `node --test`

## License
Apache-2.0, see [LICENSE](../LICENSE). The icons are excluded: see [NOTICE](../NOTICE).
