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
  const want = { owner: 'djdole', repo: 'djdole', ref: 'HEAD', path: '' };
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

import { sortItem, findNew, mergeAnswers, applyAnswers } from '../lib/answers.js';
import { setTopLevel, proposeUpdate, addAnswers, createProfile } from '../lib/github.js';
import { fetchProfile } from '../lib/repo.js';
import { ALGORITHMS, encrypt, decrypt } from '../lib/crypto.js';
import { isoMonth, profileAdditions } from '../lib/document.js';
import { emptyProfile, seal, openProfile } from '../lib/profilefile.js';
import * as vault from '../lib/vault.js';

const KEY = 'correct horse battery staple';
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
function fakeGitHub(files) {
  const writes = [];
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = url.replace('https://api.github.com/repos/o/r', '');
    const ok = data => ({ ok: true, status: 200, json: async () => data });
    if (method !== 'GET') { writes.push({ method, path, body: JSON.parse(body) }); return ok({ html_url: 'PR' }); }
    if (path === '') return ok({ default_branch: 'main' });
    if (path.startsWith('/pulls')) return ok([]);
    if (path.startsWith('/git/ref/')) return ok({ object: { sha: 'abc' } });
    const name = path.match(/^\/contents\/([^?]+)/)?.[1];
    if (name) return files[name] ? ok({ sha: name }) : { ok: false, status: 404, json: async () => ({}) };
    return ok({ content: Buffer.from(files[path.split('/').pop()]).toString('base64') });
  };
  return writes;
}
const items = [sortItem({ key: 'linkedin', question: 'LinkedIn', value: 'https://x.test/é' }),
  sortItem({ key: 'salary', question: 'Salary', value: '999999' })];
const written = writes => Buffer.from(writes[1].body.content, 'base64').toString();

test('encryption round trip in every algorithm', async () => {
  for (const algorithm of ALGORITHMS) {
    const sealed = await encrypt('{"a":"é"}', KEY, algorithm);
    assert.equal(await decrypt(sealed, KEY), '{"a":"é"}');
    await assert.rejects(decrypt(sealed, `${KEY}x`), /wrong key/);
  }
});

test('a plain public file never receives private answers', async () => {
  const writes = fakeGitHub({ 'profile.json': '{\n  "personal_info": {}\n}' });
  const res = await proposeUpdate('t', { owner: 'o', repo: 'r', path: 'profile.json' }, items);
  assert.deepEqual([res.url, res.added, res.withheld], ['PR', 1, 1]);
  assert.deepEqual(writes.map(w => `${w.method} ${w.path}`), ['POST /git/refs', 'PUT /contents/profile.json', 'POST /pulls']);
  assert.doesNotMatch(written(writes), /999999/);
});

test('an encrypted file stays encrypted and takes every answer', async () => {
  const writes = fakeGitHub({ 'profile.data': await encrypt('{\n  "personal_info": {}\n}', KEY) });
  const res = await proposeUpdate('t', { owner: 'o', repo: 'r', path: 'profile.data' }, items, { key: KEY });
  assert.deepEqual([res.added, res.withheld], [2, 0]);
  assert.doesNotMatch(written(writes), /999999/);
  assert.equal(JSON.parse(await decrypt(written(writes), KEY)).application_answers.answers.salary.value, '999999');
});

test('the profile is found by name and decrypted', async () => {
  const sealed = await encrypt('{"personal_info":{"full_name":"A B"}}', KEY);
  globalThis.fetch = async url => url.endsWith('profile.crypt')
    ? { ok: true, status: 200, text: async () => sealed } : { ok: false, status: 404 };
  const src = { owner: 'o', repo: 'r', ref: 'HEAD', path: '' };
  assert.equal((await fetchProfile(src, { key: KEY })).path, 'profile.crypt');
  await assert.rejects(fetchProfile(src, {}), /encrypted/);
});

test('new data is laid out like profile.json', () => {
  assert.deepEqual(['03/2024', 'March 2024', '2004', 'Present'].map(isoMonth), ['2024-03', '2024-03', '2004', 'Present']);
  const context = { job_company: 'Acme', job_start: '01/2020' };
  const add = profileAdditions([sortItem({ key: 'job_company', question: 'Company', value: 'Acme', context }), ...items], '2026-12-28');
  assert.deepEqual(add.work_experience, [{ company: 'Acme', start_date: '2020-01' }]);
  assert.equal(add.personal_info.LinkedIn, 'https://x.test/é');
  assert.equal(add.application_answers.answers.salary.value, '999999');
});

test('words that merely contain "reference" are not treated as references', () => {
  const { excluded } = globalThis.PAMatcher;
  for (const label of ['Preferred name', 'Shift preference', 'Preferred offices']) assert.equal(excluded({ label }), false, label);
  for (const label of ['Reference 1 name', 'References', 'Referred by', 'reference_email']) assert.equal(excluded({ label }), true, label);
});

test('an empty profile is created, encrypted when a key is set, and answers can be added to it', async () => {
  const key = 'a-long-enough-test-key';
  const plainFile = await seal(emptyProfile(), {});
  assert.equal((await openProfile(plainFile, '', 'p')).algorithm, null);
  const secretFile = await seal(emptyProfile(), { key, algorithm: 'AES-128-GCM' });
  assert.equal((await openProfile(secretFile, key, 'p')).algorithm, 'AES-128-GCM');
  const item = sortItem({ key: 'salary', question: 'Salary', value: '1' });
  assert.equal((await addAnswers(plainFile, [item], { isPublic: true })).withheld, 1); // public and plain
  assert.equal((await addAnswers(plainFile, [item], {})).added, 1); // local file
  const sealed = await addAnswers(plainFile, [item], { key, isPublic: true }); // a key encrypts it
  assert.equal((await openProfile(sealed.text, key, 'p')).profile.application_answers.answers.salary.value, '1');
});

test('with encryption unticked, files are written plain, also ones that were encrypted', async () => {
  const key = 'a-long-enough-test-key';
  const item = sortItem({ key: 'salary', question: 'Salary', value: '1' });
  const off = { key, encrypt: false };
  assert.equal((await openProfile(await seal(emptyProfile(), off), key, 'p')).algorithm, null);
  const secret = await seal(emptyProfile(), { key });
  assert.equal((await openProfile((await addAnswers(secret, [item], off)).text, key, 'p')).algorithm, null); // local
  const published = await addAnswers(secret, [item], { ...off, isPublic: true, includePrivate: true });
  assert.equal((await openProfile(published.text, '', 'p')).algorithm, null);
  await assert.rejects(openProfile(secret, '', 'p'), /is encrypted/);
  assert.equal((await addAnswers(emptyProfile(), [item], { ...off, isPublic: true })).withheld, 1);
});

test('you decide whether private answers go into pull requests', async () => {
  const item = sortItem({ key: 'salary', question: 'Salary', value: '1' });
  const plain = { isPublic: true };
  assert.equal((await addAnswers(emptyProfile(), [item], plain)).added, 0);
  assert.equal((await addAnswers(emptyProfile(), [item], { ...plain, includePrivate: true })).added, 1);
  const key = 'a-long-enough-test-key';
  assert.equal((await addAnswers(emptyProfile(), [item], { ...plain, key })).added, 1);
  assert.equal((await addAnswers(emptyProfile(), [item], { ...plain, key, includePrivate: false })).withheld, 1);
});

test('the vault keeps only ciphertext on disk and needs the passphrase', async () => {
  const area = () => {
    const data = {};
    return {
      data,
      get: async keys => Object.fromEntries([keys].flat().filter(k => k in data).map(k => [k, structuredClone(data[k])])),
      set: async patch => { Object.assign(data, structuredClone(patch)); },
      remove: async keys => { for (const k of [keys].flat()) delete data[k]; },
      clear: async () => { for (const k of Object.keys(data)) delete data[k]; }
    };
  };
  globalThis.chrome = { storage: { local: area(), session: area() } };
  const { local, session } = chrome.storage;
  local.data.token = 'old-plain-token';
  await assert.rejects(vault.create('short'), /at least/);
  await vault.create('a passphrase');
  await Promise.all([vault.write({ a: 1 }), vault.write({ b: 2 })]);
  assert.deepEqual(await vault.read(), { token: 'old-plain-token', a: 1, b: 2 });
  assert.deepEqual(Object.keys(local.data), ['vault']);
  assert.doesNotMatch(JSON.stringify(local.data), /old-plain-token|a passphrase/);
  await vault.lock();
  assert.equal(await vault.status(), 'locked');
  await assert.rejects(vault.read(), /Locked/);
  await assert.rejects(vault.unlock('not the passphrase'), /Wrong/);
  await vault.unlock('a passphrase');
  assert.equal((await vault.read()).b, 2);
  await vault.reset();
  assert.deepEqual([await vault.status(), Object.keys(session.data)], ['new', []]);
  delete globalThis.chrome;
});

test('the passphrase is optional and can be added or removed later', async () => {
  const area = () => {
    const data = {};
    return {
      data,
      get: async keys => Object.fromEntries([keys].flat().filter(k => k in data).map(k => [k, structuredClone(data[k])])),
      set: async patch => { Object.assign(data, structuredClone(patch)); },
      remove: async keys => { for (const k of [keys].flat()) delete data[k]; },
      clear: async () => { for (const k of Object.keys(data)) delete data[k]; }
    };
  };
  globalThis.chrome = { storage: { local: area(), session: area() } };
  await vault.create(null);
  await vault.write({ token: 'visible-token' });
  assert.deepEqual([await vault.status(), await vault.usesPassphrase()], ['open', false]);
  await vault.setPassphrase('a passphrase');
  assert.doesNotMatch(JSON.stringify(chrome.storage.local.data), /visible-token/);
  await vault.lock();
  assert.equal(await vault.status(), 'locked');
  await assert.rejects(vault.removePassphrase(), /Locked/);
  await vault.unlock('a passphrase');
  await vault.removePassphrase();
  assert.deepEqual([await vault.status(), (await vault.read()).token], ['open', 'visible-token']);
  delete globalThis.chrome;
});
