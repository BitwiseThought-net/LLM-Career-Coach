// The encrypted profile format of profile_crypt.py, using WebCrypto.
export const FORMAT = 'llm-career-coach/encrypted';
export const ALGORITHMS = ['AES-256-GCM', 'AES-128-GCM', 'AES-256-CBC-HMAC-SHA256'];
const ITERATIONS = 600000;
const MIN_KEY = 16;

const encoder = new TextEncoder();
const toB64 = bytes => btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join(''));
const fromB64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const header = e => encoder.encode([e.format, e.version, e.algorithm, e.kdf, e.iterations, e.salt, e.iv].join('|'));
const signed = e => new Uint8Array([...header(e), ...encoder.encode(`|${e.ciphertext}`)]);

/** The envelope if `text` is an encrypted file, else null. */
export function readEnvelope(text) {
  try {
    const data = JSON.parse(text);
    return data?.format === FORMAT ? data : null;
  } catch { return null; }
}

async function deriveKeys(passphrase, salt, iterations, algorithm) {
  if (!ALGORITHMS.includes(algorithm)) throw new Error(`Unknown encryption algorithm ${algorithm}.`);
  const length = algorithm === 'AES-128-GCM' ? 16 : algorithm === 'AES-256-GCM' ? 32 : 64;
  const base = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, length * 8));
  const aes = (raw, name) => crypto.subtle.importKey('raw', raw, name, false, ['encrypt', 'decrypt']);
  if (algorithm.endsWith('GCM')) return { gcm: await aes(bits, 'AES-GCM') };
  return {
    cbc: await aes(bits.slice(0, 32), 'AES-CBC'),
    mac: await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  };
}

export async function encrypt(text, passphrase, algorithm = ALGORITHMS[0]) {
  if ((passphrase || '').length < MIN_KEY) throw new Error(`The encryption key must be at least ${MIN_KEY} characters.`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(algorithm.includes('CBC') ? 16 : 12));
  const e = { format: FORMAT, version: 1, algorithm, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: toB64(salt), iv: toB64(iv) };
  const keys = await deriveKeys(passphrase, salt, ITERATIONS, algorithm);
  const data = encoder.encode(text);
  if (keys.gcm) {
    e.ciphertext = toB64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header(e) }, keys.gcm, data));
  } else {
    e.ciphertext = toB64(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, keys.cbc, data));
    e.mac = toB64(await crypto.subtle.sign('HMAC', keys.mac, signed(e)));
  }
  return JSON.stringify(e, null, 2) + '\n';
}

export async function decrypt(text, passphrase) {
  const e = readEnvelope(text);
  if (!e) throw new Error('This is not an encrypted profile file.');
  if (!passphrase) throw new Error('The profile is encrypted: enter the key under Settings.');
  if (e.version !== 1 || !(e.iterations >= 100000 && e.iterations <= 10000000)) throw new Error('Unsupported encrypted file.');
  const wrong = new Error('Could not decrypt: wrong key, or the file is damaged.');
  const iv = fromB64(e.iv);
  const keys = await deriveKeys(passphrase, fromB64(e.salt), e.iterations, e.algorithm);
  try {
    let plain;
    if (keys.gcm) {
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: header(e) }, keys.gcm, fromB64(e.ciphertext));
    } else {
      if (!await crypto.subtle.verify('HMAC', keys.mac, fromB64(e.mac), signed(e))) throw wrong;
      plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, keys.cbc, fromB64(e.ciphertext));
    }
    return new TextDecoder().decode(plain);
  } catch { throw wrong; }
}
