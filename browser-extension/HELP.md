# Profile Autofill: help

Profile Autofill fills job application forms from your own profile file. It never presses
**Submit** or **Next**: you review and send every application yourself.

**Contents**
- [Set up](#set-up)
- [Your profile file](#your-profile-file)
- [Encryption](#encryption)
- [Fill an application](#fill-an-application)
- [Save the answers you give](#save-the-answers-you-give)
- [Answers that are not in your profile](#answers-that-are-not-in-your-profile)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting)

## Set up

### Install
1. Clone or download the [LLM-Career-Coach](https://github.com/BitwiseThought-net/LLM-Career-Coach) repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `browser-extension` folder.
4. Pin the extension, so its icon stays in the toolbar.

### First run
1. Click the extension icon. Read what it handles and press **I agree**.
2. Choose a passphrase of at least 10 characters and press **Set passphrase**.
3. Open **Settings**, choose your profile file, set up encryption and press **Load profile**.

You enter the passphrase once each time you start Chrome. It cannot be recovered. **I forgot
it: erase everything** (press twice) deletes what the extension stored, and you set it up again.
Your profile file itself is not deleted.

### The window
Actions for the page you are on are at the top. **Settings** is below them. Settings are saved
as you type. To open them in a full tab, right-click the icon and choose **Options**.

The line at the top shows who and what is loaded, for example
`Your Name · you/you/profile.data` or `Your Name · local file profile.data`. It shows the
profile that is loaded, which changes only when you load another.

## Your profile file

Under **Settings**, choose one.

### Local profile file
- **Open existing file…** picks the profile you already have.
- **Create new file…** makes a new one. If you pick an existing file here, its contents are
  replaced.

From the toolbar window these buttons first open Settings in a tab; press the button again
there. Chrome does not give extensions folder paths, so only the file's name is shown.

If the chosen file is empty or missing, **Load profile** writes an empty profile to it. If it
cannot be recreated, use **Create new file…**. After a restart Chrome may ask you to allow
access to the file again; choose to allow it on every visit.

Resume and cover letter PDFs are not attached with a local file.

### Remote repo profile file
| Setting | What to enter |
|---|---|
| Public repo with your profile | `you/you`, or the repository's GitHub URL, or a link to the file |
| File path, from the repo root | Optional. Blank tries `profile.data`, `profile.crypt`, `profile.json` |
| GitHub token | Only needed to create or change the file |

The repository must be public. If the file does not exist, **Load profile** opens a pull
request that creates an empty one (`profile.data` unless you gave a path). Merge it, fill in
your details, and load again.

**Making a token:** on GitHub, create a
[fine-grained token](https://github.com/settings/personal-access-tokens/new) for your profile
repository only, with **Contents** and **Pull requests** set to read and write.

The profile is copied into the extension when you load it. **Press Load profile again after the
file changes.** GitHub can take a few minutes to serve a new version.

### What goes in the file
The file is JSON. A new one is empty, so add your details, for example:

```json
{
  "personal_info": {
    "full_name": "Ann B. Example", "email": "ann@example.com", "phone": "555-0100",
    "location": "Kent, WA", "linkedin": "https://linkedin.com/in/ann", "github": "https://github.com/ann"
  },
  "work_experience": [
    { "company": "Example Co", "title_by_variant": { "GENERIC": "Engineer" },
      "start_date": "2022-03", "end_date": "Present", "location": "Seattle, WA",
      "bullets": [{ "text": "Built the thing." }] }
  ],
  "education": [
    { "institution": "Example University", "degree": "BS",
      "field of study": "Computer Science", "graduation date": "2021-06" }
  ],
  "skills": { "languages": ["Python", "Go"] }
}
```

`personal_info.full_name` must be present. To edit an encrypted file, see
[Editing an encrypted file](#editing-an-encrypted-file).

## Encryption

These settings are about your **profile file** and downloads. They are separate from the
passphrase, which protects what the extension stores.

**Encrypt the profile data file** (ticked by default) shows:
- **Algorithm:** `AES-256-GCM` (default), `AES-128-GCM` or `AES-256-CBC-HMAC-SHA256`. Loading an
  encrypted file selects its algorithm; you can then pick another for the next write.
- **Key:** at least 16 characters. Use the same key as your `PROFILE_ENCRYPT_KEY` if you use the
  LLM-Career-Coach actions. A lost key cannot be recovered, so keep a copy.

With a key, everything the extension writes to the profile file is encrypted, even if the file
was plain before. Without a key it is written as plain text.

**Unticked**, the fields are hidden and the extension writes plain text, including to a file
that was encrypted before. **In a public repo that publishes your whole profile, and it stays in
the repository's history.** To load an encrypted file, tick the box and enter the key.

### Editing an encrypted file
From a clone of LLM-Career-Coach:

```
tools/profile-crypt.sh decrypt profile.data profile.json
tools/profile-crypt.sh encrypt profile.json profile.data --force
```

On Windows use `tools\profile-crypt.ps1`. Add `--help` to see all options. Delete the plain copy
afterwards and never commit it.

## Fill an application

1. Open the application page and click the icon.
2. Choose a **Resume variant**.
3. Tick or untick **Attach resume and cover letter PDFs** (remote repo only).
4. Press **Fill this page**.
5. Check every filled field. They are outlined in amber.

On a form with several steps, press **Fill this page** on each step.

### Resume variants
`GENERIC` is always there. The others come from your data: folders under `generated/` in your
repo, and names under `summary_variants` that also appear in a job's `title_by_variant`. The
variant picks job titles, the summary and which documents are attached.

PDFs come from `generated/` (GENERIC) or `generated/<VARIANT>/`, with "Resume" or "Cover Letter"
in the file name. A `.txt` cover letter there fills cover letter text boxes. They are generic
documents, so check that they suit the job.

### What it fills, and what it leaves
- Text fields, text areas, drop-downs, radio buttons and checkboxes it can match.
- It does not overwrite a field that already has a value, and never unticks anything.
- It never fills passwords, government IDs, date of birth, demographic or criminal history
  questions, signatures, consent or agreement boxes, or reference and emergency contacts.

### Other buttons
- **Undo** clears what Fill put on the page.
- **Allow embedded form** appears when the form comes from another site (Greenhouse, Lever,
  Ashby, iCIMS, Workday, SmartRecruiters, Jobvite, Workable or BambooHR). Press it, allow access,
  then fill.
- **Copy a value by hand** lists your values. Click one to copy it.

### Fill these yourself
- Custom drop-downs, type-ahead and rich text boxes. Saved answers are shown for you to copy.
- Extra job or education blocks: press the site's **Add** button for each one, then Fill.
- Date pickers that need a day, since the profile holds only month and year.

## Save the answers you give

The extension can learn the answers that are not in your profile yet.

1. Press **Fill this page**. Do this first, so later picks on custom controls are noticed.
2. Answer the remaining questions.
3. Before you submit, press **Review typed answers**.
4. Untick anything you do not want kept, and press **Save ticked answers**.

Text, drop-down, radio and checkbox answers are read. A group of checkboxes is saved as one
answer. Answers that look specific to one job, such as "Why this company?", start unticked and
are not reused on later forms.

### Where they go
Set this under **When you save typed answers**:

| Setting | Effect |
|---|---|
| Add new answers to the profile file | Off by default. A local file is written directly. A repo file is changed by pull request, never on the default branch |
| Include private answers… in pull requests | Salary, address, contact details, work authorization and similar. Ticked at first for encrypted files, unticked for plain ones |
| Remember them on this device | On by default. They are filled in next time |
| Download the new data | Nothing (default), application data, profile data or both |

In the profile file, answers are kept in an `application_answers` section, which the resume
generator never sends to a model. While a pull request from the extension is open, later answers
are added to it.

**Downloads:** *application data* is every question and answer read from the page. *Profile data*
is only the ticked answers, laid out like the profile so you can merge them. The files are
`.crypt` when encryption is on and a key is set, else `.json`.

## Answers that are not in your profile

Under this heading in Settings you can enter things forms often ask: preferred name, address,
work authorization, sponsorship, relocation, salary, notice period and how you heard about the
job. Press **Save answers**. These stay on this device and take priority over the profile.

## Privacy and security

- Nothing is read or stored until you press **I agree**.
- Your token, key, profile, settings and saved answers are encrypted under your passphrase. The
  one exception is Chrome's reference to your chosen local file.
- **Lock now** forgets the passphrase until you enter it again.
- **Delete saved answers on this device** (press twice) removes remembered answers and the ones
  you entered under "Answers that are not in your profile".
- Data goes only to GitHub, to read your profile file and, when you choose, to change it. Filled
  values and attached files go to the job site's page. There are no analytics or ads.
- Downloads and a local profile file are ordinary files: they are protected only if encrypted.

## Troubleshooting

| What you see | What to do |
|---|---|
| "… is encrypted. Tick “Encrypt the profile data file”" | Tick the box and enter the key |
| "Could not decrypt: wrong key, or the file is damaged" | Check the key matches the one used to encrypt |
| "… not found. Is the repository public?" or a GitHub error | Check the repo name, the path and that the repo is public |
| A GitHub error when saving | Check the token has not expired and has the two permissions |
| Chrome has not allowed access to the file | Open Settings in a tab and press **Load profile** |
| Nothing was filled | Load a profile with your details in it. For an embedded form, use **Allow embedded form** |
| A change to your profile does not show | Press **Load profile** again |
| Browser pages or the Chrome Web Store | Chrome does not let extensions act on them |

Still stuck? [Open an issue](https://github.com/BitwiseThought-net/LLM-Career-Coach/issues). Do not
include your key, token or profile.
