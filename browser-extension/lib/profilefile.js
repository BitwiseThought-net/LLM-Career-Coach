// What goes into a profile file, local or remote.
import { readEnvelope, decrypt, encrypt } from './crypto.js';

export const DEFAULT_NAME = 'profile.data';

/** The file is written encrypted when there is a key, unless encryption is switched off. */
export async function seal(text, { key, algorithm, encrypt: wanted = true } = {}) {
  return key && wanted ? encrypt(text, key, algorithm || undefined) : text;
}

export const emptyProfile = () => JSON.stringify({
  personal_info: { full_name: '', email: '', phone: '', location: '' },
  work_experience: [], education: [], skills: {}
}, null, 2) + '\n';

/** Decrypts if needed and checks that this is a profile. */
export async function openProfile(text, key, name) {
  const envelope = readEnvelope(text);
  if (envelope && !key) throw new Error(`${name} is encrypted. Tick “Encrypt the profile data file” and enter its key.`);
  const plain = envelope ? await decrypt(text, key) : text;
  let profile;
  try { profile = JSON.parse(plain); } catch { throw new Error(`${name} is not valid JSON.`); }
  if (typeof profile?.personal_info?.full_name !== 'string') throw new Error(`${name} has no personal_info.full_name.`);
  return { profile, plain, algorithm: envelope?.algorithm || null };
}
