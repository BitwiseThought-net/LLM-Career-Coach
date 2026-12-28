// Locating and downloading files from a public GitHub repository.
import { readEnvelope, decrypt } from './crypto.js';

const RAW = 'https://raw.githubusercontent.com';
const DEFAULT_PATHS = ['profile.data', 'profile.crypt', 'profile.json'];

/** Accepts "owner/repo", a repo URL, a blob URL or a raw URL. */
export function parseSource(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('Enter a GitHub repository or profile.json URL.');
  if (/^[\w.-]+\/[\w.-]+$/.test(s)) s = `https://github.com/${s}`;
  let u;
  try { u = new URL(s); } catch { throw new Error('That is not a valid URL.'); }
  if (u.protocol !== 'https:') throw new Error('The URL must start with https://');
  const p = u.pathname.split('/').filter(Boolean);
  let owner, repo, ref = 'HEAD', path = '';
  if (u.hostname === 'github.com' && p.length >= 2) {
    [owner, repo] = p;
    if (p[2] === 'blob' && p.length >= 5) { ref = p[3]; path = p.slice(4).join('/'); }
    else if (p[2] === 'tree' && p[3]) ref = p[3];
  } else if (u.hostname === 'raw.githubusercontent.com' && p.length >= 4) {
    let rest;
    [owner, repo, ...rest] = p;
    if (rest[0] === 'refs' && rest[1] === 'heads') rest = rest.slice(2);
    ref = rest[0]; path = rest.slice(1).join('/');
  } else {
    throw new Error('Use a github.com or raw.githubusercontent.com URL.');
  }
  return { owner, repo: repo.replace(/\.git$/, ''), ref, path };
}

export const rawUrl = ({ owner, repo, ref }, path) =>
  `${RAW}/${owner}/${repo}/${ref}/${path.split('/').map(s => encodeURIComponent(decodeURIComponent(s))).join('/')}`;

/**
 * Downloads and, if needed, decrypts the profile. `path` (from Settings or the URL)
 * is relative to the repository root; blank tries the default names.
 */
export async function fetchProfile(src, { path, key } = {}) {
  const wanted = (path || src.path || '').trim().replace(/^\/+/, '');
  for (const candidate of wanted ? [wanted] : DEFAULT_PATHS) {
    const res = await fetch(rawUrl(src, candidate), { cache: 'no-store' });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`GitHub returned ${res.status}.`);
    let text = await res.text();
    const envelope = readEnvelope(text);
    if (envelope) text = await decrypt(text, key);
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`${candidate} is not valid JSON.`); }
    if (!data?.personal_info?.full_name) throw new Error('The file has no personal_info.full_name.');
    return { profile: data, path: candidate, algorithm: envelope?.algorithm || null };
  }
  throw new Error(`${wanted || DEFAULT_PATHS.join(', ')} not found. Is the repository public?`);
}

/** Lists the repo's generated/ files (resumes and cover letters). Optional: returns [] on failure. */
export async function listGenerated(src) {
  try {
    const res = await fetch(`https://api.github.com/repos/${src.owner}/${src.repo}/git/trees/${src.ref}?recursive=1`);
    if (!res.ok) return [];
    const { tree = [] } = await res.json();
    return tree.filter(t => t.type === 'blob' && t.path.startsWith('generated/')).map(t => t.path);
  } catch { return []; }
}

/** generated/<file> is GENERIC; generated/<VARIANT>/<file> belongs to that variant. */
export function findDocument(files, variant, kind, ext) {
  const word = kind === 'resume' ? /resume/i : /cover[ _-]?letter/i;
  const dir = variant === 'GENERIC' ? 'generated' : `generated/${variant}`;
  return files.find(f => {
    const cut = f.lastIndexOf('/');
    const name = f.slice(cut + 1);
    return f.slice(0, cut) === dir && word.test(name) && name.toLowerCase().endsWith(`.${ext}`);
  }) || null;
}
