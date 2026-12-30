// Writes to GitHub with the user's fine-grained token.
import { mergeAnswers } from './answers.js';
import { readEnvelope, decrypt } from './crypto.js';
import { seal, openProfile, emptyProfile } from './profilefile.js';
const API = 'https://api.github.com';

async function call(token, path, { method = 'GET', body, ok404 = false } = {}) {
  const res = await fetch(`${API}${path}`, {
    method, cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body)
  });
  if (res.status === 404 && ok404) return null;
  if (!res.ok) {
    const why = (await res.json().catch(() => ({}))).message || res.statusText;
    throw Object.assign(new Error(`GitHub: ${why} (${res.status})`), { status: res.status });
  }
  return res.json();
}

const toBase64 = text => btoa(Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join(''));
const fromBase64 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));
const repoPath = r => `/repos/${r.owner}/${r.repo}`;
const filePath = p => p.split('/').map(encodeURIComponent).join('/');

async function readFile(token, repo, path, ref) {
  const meta = await call(token, `${repoPath(repo)}/contents/${filePath(path)}${ref ? `?ref=${ref}` : ''}`, { ok404: true });
  if (!meta) return null;
  const blob = await call(token, `${repoPath(repo)}/git/blobs/${meta.sha}`);
  return { sha: meta.sha, text: fromBase64(blob.content) };
}

/** Throws unless GitHub confirms the repository is private. */
export async function requirePrivate(token, repo) {
  if (!token) throw new Error('Add a GitHub token in Settings.');
  const info = await call(token, repoPath(repo));
  if (info.private !== true) throw new Error(`${repo.owner}/${repo.repo} is not private, so nothing was written to it.`);
}

/** Position just past the JSON value that starts at i. */
function skipValue(s, i) {
  let depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      for (i++; s[i] !== '"'; i++) if (s[i] === '\\') i++;
      if (!depth) return i + 1;
    } else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { if (!depth) return i; if (!--depth) return i + 1; }
    else if (!depth && c === ',') return i;
  }
  return i;
}

/** Replaces or appends one top-level key, leaving every other byte of the file alone. */
export function setTopLevel(text, key, value) {
  const body = JSON.stringify(value, null, 2).replace(/\n/g, '\n  ');
  let i = text.indexOf('{') + 1;
  const space = () => { while (/[\s,]/.test(text[i])) i++; };
  for (space(); text[i] === '"'; space()) {
    const end = skipValue(text, i);
    const name = JSON.parse(text.slice(i, end));
    i = text.indexOf(':', end) + 1;
    while (/\s/.test(text[i])) i++;
    const stop = skipValue(text, i);
    if (name === key) return text.slice(0, i) + body + text.slice(stop).replace(/^/, '');
    i = stop;
  }
  const close = text.lastIndexOf('}');
  const head = text.slice(0, close).replace(/\s+$/, '');
  return `${head}${head.endsWith('{') ? '' : ','}\n  ${JSON.stringify(key)}: ${body}\n${text.slice(close)}`;
}

/** Adds answers to the text of a profile file. Reading an encrypted file needs the key.
 * `encrypt: false` writes plain text, except that an encrypted file in a public repository stays
 * encrypted. `isPublic`: the file goes to a public repository, so `includePrivate` says whether
 * answers marked private go in too; left unset, only when the result is encrypted. */
export async function addAnswers(fileText, items, { key, algorithm, isPublic, encrypt = true, includePrivate } = {}) {
  const envelope = readEnvelope(fileText);
  const plain = envelope ? await decrypt(fileText, key) : fileText;
  const sealed = !!key && (encrypt || (!!isPublic && !!envelope));
  const allowed = !isPublic || (includePrivate ?? sealed) ? items : items.filter(i => i.category !== 'private');
  const section = JSON.parse(plain).application_answers || {
    _note: 'Answers saved from job application forms by the autofill extension. Not used to generate resumes.'
  };
  const { merged, added } = mergeAnswers(section.answers, allowed);
  const updated = setTopLevel(plain, 'application_answers', { ...section, answers: merged });
  return {
    added, withheld: items.length - allowed.length, plain: updated, encrypted: sealed,
    text: added ? await seal(updated, { key, algorithm: algorithm || envelope?.algorithm, encrypt: sealed }) : fileText
  };
}

/** The autofill pull request that is already open, or a new branch name. */
async function workBranch(token, src) {
  const root = repoPath(src);
  const base = (await call(token, root)).default_branch;
  const open = await call(token, `${root}/pulls?state=open&per_page=100`);
  const existing = open.find(p => p.head.ref.startsWith('autofill/') && p.head.repo?.full_name?.toLowerCase() === `${src.owner}/${src.repo}`.toLowerCase());
  return { base, existing, branch: existing?.head.ref || `autofill/profile-data-${Date.now()}` };
}

/** Commits one file on the branch and makes sure there is a pull request for it. */
async function commit(token, src, { base, existing, branch }, { path, text, sha, title, body }) {
  const root = repoPath(src);
  if (!existing) {
    const head = await call(token, `${root}/git/ref/heads/${base}`);
    await call(token, `${root}/git/refs`, { method: 'POST', body: { ref: `refs/heads/${branch}`, sha: head.object.sha } });
  }
  await call(token, `${root}/contents/${filePath(path)}`, {
    method: 'PUT', body: { message: title, branch, ...(sha && { sha }), content: toBase64(text) }
  });
  if (existing) return existing.html_url;
  try {
    return (await call(token, `${root}/pulls`, { method: 'POST', body: { title, head: branch, base, body } })).html_url;
  } catch (e) {
    if (e.status !== 422) throw e; // a workflow may have opened the pull request first
    const [pr] = await call(token, `${root}/pulls?state=open&head=${src.owner}:${branch}`);
    return pr?.html_url;
  }
}

/**
 * For a profile file that is not in the repository: opens a pull request that creates an empty
 * one. If an open autofill pull request already holds the file, that copy is returned instead.
 */
export async function createProfile(token, src, path, { key, algorithm, encrypt = true } = {}) {
  if (!token) throw new Error(`${path} does not exist. Add a GitHub token to create it with a pull request.`);
  const work = await workBranch(token, src);
  const onBase = await readFile(token, src, path, work.base);
  const found = onBase || (work.existing && await readFile(token, src, path, work.branch));
  if (found) return { ...await openProfile(found.text, key, path), created: false, pending: !onBase, url: work.existing?.html_url };
  const plain = emptyProfile();
  const url = await commit(token, src, work, {
    path, text: await seal(plain, { key, algorithm, encrypt }), title: 'Create the profile file',
    body: 'An empty profile. Fill in your details after merging.'
  });
  return { profile: JSON.parse(plain), algorithm: key && encrypt ? algorithm : null, created: true, pending: true, url };
}

/** Adds answers to the profile on a branch and opens (or reuses) a pull request. Never writes to
 * the default branch. The file is written as `addAnswers` describes. */
export async function proposeUpdate(token, src, items, { key, algorithm, encrypt, includePrivate } = {}) {
  if (!token) throw new Error('Add a GitHub token in Settings.');
  const work = await workBranch(token, src);
  const file = await readFile(token, src, src.path, work.existing ? work.branch : work.base);
  if (!file) throw new Error(`${src.path} was not found. Press Load profile to create it.`);
  const { added, withheld, text, encrypted } = await addAnswers(file.text, items, { key, algorithm, encrypt, includePrivate, isPublic: true });
  if (!added) return { added, withheld, url: work.existing?.html_url };
  const url = await commit(token, src, work, {
    path: src.path, text, sha: file.sha, title: 'Add job application answers to the profile',
    body: encrypted ? `The file is encrypted. To review it: tools/profile-crypt.sh decrypt ${src.path}` : 'Review every value: this repository is public.'
  });
  return { added, withheld, url };
}
