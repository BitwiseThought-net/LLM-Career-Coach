// Everything the extension keeps on disk, encrypted under your passphrase (AES-256-GCM,
// PBKDF2-SHA256). The derived key is held in session memory, so you unlock once per
// browser session. The passphrase itself is never stored.
const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 10;
/** What versions before 3.5.0 stored as plain text. */
const OLD = ['mode', 'loaded', 'source', 'profilePath', 'algorithm', 'key', 'encrypt', 'includePrivate', 'updatePr', 'token',
  'remember', 'download', 'profile', 'profileFile', 'files', 'extras', 'variant', 'answers', 'applications'];

const b64 = bytes => btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join(''));
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
let queue = Promise.resolve();
/** One change at a time, so quick edits cannot overwrite each other. */
const inTurn = run => (queue = queue.catch(() => {}).then(run));

async function derive(passphrase, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, material, 256));
}

const aes = raw => crypto.subtle.importKey('raw', bytes(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function box(data, raw, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(raw), new TextEncoder().encode(JSON.stringify(data)));
  return { salt, iv: b64(iv), data: b64(sealed) };
}

async function unbox(vault, raw) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(vault.iv) }, await aes(raw), bytes(vault.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

const stored = async () => (await chrome.storage.local.get('vault')).vault;
const sessionKey = async () => (await chrome.storage.session.get('vaultKey')).vaultKey;

export async function status() {
  if (!await stored()) return 'new';
  return await sessionKey() ? 'open' : 'locked';
}

export async function create(passphrase) {
  if ((passphrase || '').length < MIN_PASSPHRASE) throw new Error(`Use at least ${MIN_PASSPHRASE} characters.`);
  if (await stored()) throw new Error('A passphrase is already set.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const raw = await derive(passphrase, salt);
  const data = await chrome.storage.local.get(OLD);
  await chrome.storage.local.set({ vault: await box(data, raw, b64(salt)) });
  await chrome.storage.local.remove(OLD);
  await chrome.storage.session.set({ vaultKey: raw });
}

export async function unlock(passphrase) {
  const vault = await stored();
  const raw = await derive(passphrase, bytes(vault.salt));
  try { await unbox(vault, raw); } catch { throw new Error('Wrong passphrase.'); }
  await chrome.storage.session.set({ vaultKey: raw });
}

export const lock = () => chrome.storage.session.remove(['vaultKey', 'pending']);

async function open() {
  const [vault, raw] = [await stored(), await sessionKey()];
  if (!vault || !raw) throw new Error('Locked. Open the extension and enter your passphrase.');
  return { vault, raw, data: await unbox(vault, raw) };
}

export const read = () => inTurn(async () => (await open()).data);

const change = edit => inTurn(async () => {
  const { vault, raw, data } = await open();
  edit(data);
  await chrome.storage.local.set({ vault: await box(data, raw, vault.salt) });
});

export const write = patch => change(data => Object.assign(data, patch));
export const remove = names => change(data => names.forEach(n => delete data[n]));

/** For a forgotten passphrase: deletes everything, including the consent. */
export async function reset() {
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
  globalThis.indexedDB?.deleteDatabase('profile-autofill'); // the chosen local file
}
