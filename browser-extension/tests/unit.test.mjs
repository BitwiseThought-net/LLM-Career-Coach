import test from 'node:test';
import assert from 'node:assert/strict';
import '../content/matcher.js';
import { parseSource, findDocument } from '../lib/repo.js';
import { buildValues, monthYear } from '../lib/profile.js';

const { classify } = globalThis.PAMatcher;
const c = (label, extra = {}) => classify({ label, type: 'text', ...extra });

test('common labels', () => {
  const cases = {
    'First Name *': 'first_name', 'Last name': 'last_name', 'Full name': 'full_name', 'Name': 'full_name',
    'Email Address': 'email', 'Phone': 'phone', 'LinkedIn Profile': 'linkedin', 'GitHub URL': 'github',
    'Website': 'portfolio', 'Current company': 'current_company', 'Company': 'job_company',
    'Company name': 'job_company', 'Job Title': 'job_title', 'City': 'city', 'State': 'state',
    'ZIP code': 'postal_code', 'How many years of experience do you have?': 'years_experience',
    'Are you legally authorized to work in the United States?': 'work_authorized',
    'Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)?': 'needs_sponsorship',
    'Phone Extension': 'phone_ext'
  };
  for (const [label, key] of Object.entries(cases)) assert.equal(c(label), key, label);
});

test('sensitive and third-party fields are ignored', () => {
  for (const label of ['Social Security Number', 'Date of birth', 'Gender', 'Race / Ethnicity',
    'Veteran status', 'Disability', 'Reference name', 'Emergency contact phone', 'Signature'])
    assert.equal(c(label), null, label);
  assert.equal(c('Name', { section: 'References' }), null);
  assert.equal(c('Password', { type: 'password' }), null);
});

test('long free-text questions are not mistaken for simple fields', () => {
  assert.equal(c('Describe a time you disagreed with your company about an important technical decision'), null);
});

test('source URLs', () => {
  const want = { owner: 'djdole', repo: 'djdole', ref: 'HEAD', path: 'profile.json' };
  assert.deepEqual(parseSource('djdole/djdole'), want);
  assert.deepEqual(parseSource('https://github.com/djdole/djdole'), want);
  assert.equal(parseSource('https://github.com/a/b/blob/main/x/profile.json').path, 'x/profile.json');
  assert.equal(parseSource('https://raw.githubusercontent.com/a/b/refs/heads/main/profile.json').ref, 'main');
  assert.throws(() => parseSource('https://example.com/profile.json'));
});

test('documents and values', () => {
  const files = ['generated/A Resume.pdf', 'generated/SDE/A Resume (SDE).pdf', 'generated/A Cover Letter.pdf'];
  assert.equal(findDocument(files, 'SDE', 'resume', 'pdf'), files[1]);
  assert.equal(findDocument(files, 'GENERIC', 'cover', 'pdf'), files[2]);
  assert.equal(monthYear('2024-03'), '03/2024');
  const v = buildValues({ personal_info: { full_name: 'Ann B Cee', Phone: '1', location: 'Kent, WA' } }, 'GENERIC', { city: 'X' });
  assert.deepEqual([v.single.first_name, v.single.middle_name, v.single.last_name, v.single.phone, v.single.city],
    ['Ann', 'B', 'Cee', '1', 'X']);
});

import { sortItem, findNew, mergeAnswers, applyAnswers, allowed, defaultSaveOptions } from '../lib/answers.js';
import { setTopLevel, savePrivate, proposePublic } from '../lib/github.js';

test('answers are sorted, compared and merged', () => {
  assert.equal(sortItem({ key: 'salary', question: 'Salary', value: '1' }).category, 'private');
  assert.equal(sortItem({ key: null, question: 'Do you hold a security clearance?', value: 'No' }).category, 'private');
  assert.equal(sortItem({ key: null, question: 'Why this company?', value: 'x' }).reuse, false);
  const values = buildValues({ personal_info: { full_name: 'A B' }, work_experience: [{ company: 'Acme', start_date: '2020-01' }] });
  const found = findNew([{ key: 'job_start', question: 'From', value: '01/2020' }, { key: 'first_name', question: 'First', value: 'a' },
    { key: null, question: 'T-shirt size', value: 'L' }], values);
  assert.equal(findNew([{ key: null, question: 'Clearance?', value: 'A B' }], values).length, 1, 'a value known elsewhere is still new here');
  assert.deepEqual(found.map(f => f.id), ['q:t-shirt size']);
  const { merged } = mergeAnswers({}, found);
  assert.equal(mergeAnswers(merged, [{ ...found[0], value: 'M' }]).added, 0, 'no overwrite by default');
  assert.equal(applyAnswers(values, merged).answers['q:t-shirt size'], 'L');
  assert.equal(allowed('private', 'publicRepo'), false);
  assert.equal(allowed('applications', 'publicRepo'), false);
  assert.equal(defaultSaveOptions().applications.device, false);
});

test('only one top-level section of profile.json changes', () => {
  const before = '{\n  "a": "br}ace \\" \\u2014",\n  "b": [1, {"c": 2}]\n}\n';
  const once = setTopLevel(before, 'application_answers', { answers: { x: 1 } });
  assert.ok(once.startsWith(before.slice(0, -3)));
  const twice = setTopLevel(once, 'application_answers', { answers: { x: 2 } });
  assert.equal(JSON.parse(twice).application_answers.answers.x, 2);
  assert.equal(twice.replace('"x": 2', '"x": 1'), once);
  assert.equal(JSON.parse(setTopLevel(twice, 'a', 'z')).a, 'z');
});

/** Stand-in for api.github.com that records every write. */
function fakeGitHub({ isPrivate, files }) {
  const writes = [];
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = url.replace('https://api.github.com/repos/o/r', '');
    const ok = data => ({ ok: true, status: 200, json: async () => data });
    if (method !== 'GET') { writes.push({ method, path, body: JSON.parse(body) }); return ok({ html_url: 'PR' }); }
    if (path === '') return ok({ private: isPrivate, default_branch: 'main' });
    if (path.startsWith('/pulls')) return ok([]);
    if (path.startsWith('/git/ref/')) return ok({ object: { sha: 'abc' } });
    const name = path.match(/^\/contents\/([^?]+)/)?.[1];
    if (name) return files[name] ? ok({ sha: name }) : { ok: false, status: 404, json: async () => ({}) };
    return ok({ content: Buffer.from(files[path.split('/').pop()]).toString('base64') });
  };
  return writes;
}
const item = sortItem({ key: 'linkedin', question: 'LinkedIn', value: 'https://x.test/é' });

test('refuses to write private data to a public repo', async () => {
  const writes = fakeGitHub({ isPrivate: false, files: {} });
  await assert.rejects(savePrivate('t', { owner: 'o', repo: 'r' }, [item]), /not private/);
  assert.equal(writes.length, 0);
});

test('private repo gets the data file', async () => {
  const writes = fakeGitHub({ isPrivate: true, files: {} });
  assert.equal(await savePrivate('t', { owner: 'o', repo: 'r' }, [item]), 1);
  assert.deepEqual(writes.map(w => w.path), ['/contents/private_profile.json', '/contents/profile_additions.json']);
  const saved = JSON.parse(Buffer.from(writes[0].body.content, 'base64').toString());
  assert.equal(saved.answers.linkedin.value, item.value);
});

test('public repo changes go to a branch and a pull request', async () => {
  const writes = fakeGitHub({ isPrivate: false, files: { 'profile.json': '{\n  "personal_info": {}\n}' } });
  const res = await proposePublic('t', { owner: 'o', repo: 'r', path: 'profile.json' }, [item]);
  assert.equal(res.url, 'PR');
  assert.deepEqual(writes.map(w => `${w.method} ${w.path}`), ['POST /git/refs', 'PUT /contents/profile.json', 'POST /pulls']);
  assert.match(writes[1].body.branch, /^autofill\//);
});

import { isoMonth, privateDocument, profileAdditions } from '../lib/document.js';

test('private file is profile-shaped and the additions file leaks nothing private', () => {
  assert.deepEqual(['03/2024', 'March 2024', '2004', 'Present'].map(isoMonth), ['2024-03', '2024-03', '2004', 'Present']);
  const context = { job_company: 'Acme', job_title: 'Dev', job_start: '01/2020' };
  const doc = privateDocument({ mine: 1 }, [
    sortItem({ key: 'job_company', question: 'Company', value: 'Acme', context }),
    sortItem({ key: 'job_title', question: 'Title', value: 'Dev', context }),
    sortItem({ key: 'salary', question: 'Salary', value: '999999' }),
    sortItem({ key: 'linkedin', question: 'LinkedIn', value: 'L' }),
    sortItem({ key: null, question: 'T-shirt', value: 'XL' })], '2026-12-27');
  assert.equal(doc.mine, 1);
  assert.equal(doc.application_preferences.salary, '999999');
  const add = profileAdditions(doc.answers, '2026-12-27');
  assert.deepEqual(add.work_experience, [{ company: 'Acme', title_by_variant: { GENERIC: 'Dev' }, start_date: '2020-01' }]);
  assert.equal(add.personal_info.LinkedIn, 'L');
  assert.doesNotMatch(JSON.stringify(add), /999999|XL/);
});
