// Writes to GitHub with the user's fine-grained token.
import { mergeAnswers } from './answers.js';
import { readEnvelope, decrypt, encrypt } from './crypto.js';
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

/** Adds answers to the profile on a branch and opens (or reuses) a pull request. Never writes to the default branch. An encrypted
 * file stays encrypted. A plain one never receives answers marked private. */
export async function proposeUpdate(token, src, items, { key, algorithm } = {}) {
  if (!token) throw new Error('Add a GitHub token in Settings.');
  const root = repoPath(src);
  const base = (await call(token, root)).default_branch;
  const open = await call(token, `${root}/pulls?state=open&per_page=100`);
  const existing = open.find(p => p.head.ref.startsWith('autofill/') && p.head.repo?.full_name?.toLowerCase() === `${src.owner}/${src.repo}`.toLowerCase());
  const branch = existing?.head.ref || `autofill/profile-data-${Date.now()}`;
  const file = await readFile(token, src, src.path, existing ? branch : base);
  if (!file) throw new Error(`${src.path} was not found.`);
  const envelope = readEnvelope(file.text);
  const plain = envelope ? await decrypt(file.text, key) : file.text;
  const allowed = envelope ? items : items.filter(i => i.category !== 'private');
  const withheld = items.length - allowed.length;
  const section = JSON.parse(plain).application_answers || {
    _note: 'Answers saved from job application forms by the autofill extension. Not used to generate resumes.'
  };
  const { merged, added } = mergeAnswers(section.answers, allowed);
  if (!added) return { added: 0, withheld, url: existing?.html_url };

  if (!existing) {
    const head = await call(token, `${root}/git/ref/heads/${base}`);
    await call(token, `${root}/git/refs`, { method: 'POST', body: { ref: `refs/heads/${branch}`, sha: head.object.sha } });
  }
  let text = setTopLevel(plain, 'application_answers', { ...section, answers: merged });
  if (envelope) text = await encrypt(text, key, algorithm || envelope.algorithm);
  await call(token, `${root}/contents/${filePath(src.path)}`, {
    method: 'PUT', body: { message: 'Add job application answers to the profile', branch, sha: file.sha, content: toBase64(text) }
  });
  if (existing) return { added, withheld, url: existing.html_url };
  try {
    const pr = await call(token, `${root}/pulls`, {
      method: 'POST', body: { title: 'Add job application answers to the profile', head: branch, base,
        body: envelope ? `The file is encrypted. To review it: tools/profile-crypt.sh decrypt ${src.path}` : 'Review every value: this repository is public.' }
    });
    return { added, withheld, url: pr.html_url };
  } catch (e) {
    if (e.status !== 422) throw e; // a workflow may have opened the pull request first
    const [pr] = await call(token, `${root}/pulls?state=open&head=${src.owner}:${branch}`);
    return { added, withheld, url: pr?.html_url };
  }
}
