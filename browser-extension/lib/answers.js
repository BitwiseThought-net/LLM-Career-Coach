// Sorting, comparing and merging answers typed into application forms. Pure functions.
export const CATEGORIES = [
  ['profile', 'Public profile data', 'links, names, skills, work and school entries'],
  ['private', 'Private data', 'address, contact details, salary, work authorization'],
  ['other', 'Other screening answers', 'any other question the form asked'],
  ['applications', 'All job-entered data', 'a log of every field, per application']
];
export const DESTINATIONS = [['device', 'This device'], ['privateRepo', 'Private repo'], ['publicRepo', 'Public repo']];

/** Private data and the application log can never be written to the public repo. */
export const allowed = (category, dest) => dest !== 'publicRepo' || category === 'profile' || category === 'other';

export const defaultSaveOptions = () => Object.fromEntries(CATEGORIES.map(([c]) =>
  [c, { device: c !== 'applications', privateRepo: false, publicRepo: false }]));

const PROFILE = ['full_name', 'first_name', 'middle_name', 'last_name', 'preferred_name', 'linkedin', 'github',
  'portfolio', 'orcid', 'current_company', 'current_title', 'years_experience', 'skills',
  'job_company', 'job_title', 'job_start', 'job_end', 'job_location', 'job_description',
  'school', 'degree', 'major', 'grad_year'];
const PRIVATE = ['email', 'phone', 'phone_ext', 'phone_type', 'phone_country', 'street', 'city', 'state', 'postal_code',
  'country', 'location', 'salary', 'work_authorized', 'needs_sponsorship', 'relocate', 'start_availability'];
const PRIVATE_WORDS = /address|salary|compensation|visa|sponsor|authori[sz]|citizen|clearance|phone|e-?mail|relocat|\bage\b|years old/i;
const REPEATED = /^(job_|school$|degree$|major$|grad_year$)/;

const norm = v => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const loose = v => norm(v).replace(/^https?:\/\/(www\.)?/, '').replace(/[^\p{L}\p{N}+#]/gu, '');

/** item = {key, question, value}; adds category, storage id and whether it may be reused. */
export function sortItem({ key, question, value, long, context }) {
  const category = PRIVATE.includes(key) || (!key && PRIVATE_WORDS.test(question)) ? 'private'
    : PROFILE.includes(key) ? 'profile' : 'other';
  const oneOff = ['cover_letter', 'summary'].includes(key) ||
    (!key && (long || /\bwhy\b|this (role|position|company|job)|describe|tell us/i.test(question)));
  const repeated = !!key && REPEATED.test(key);
  const id = !key ? `q:${norm(question)}` : repeated ? `${key}:${norm(value).slice(0, 80)}` : key;
  return { key, question, value, category, id, oneOff, reuse: !oneOff && !repeated, ...(context && { context }) };
}

const spellings = v => {
  const m = /^(\d{4})-(\d{2})$/.exec(v); // forms want MM/YYYY where the profile holds YYYY-MM
  return m ? [v, `${m[2]}/${m[1]}`, m[1]] : [v];
};

/** What we already hold for this particular question. A "No" elsewhere says nothing about it. */
function knownFor(item, values, answers) {
  const out = [answers[item.id]?.value];
  if (item.key) {
    out.push(values.single[item.key]);
    for (const row of [...values.experience, ...values.education]) out.push(row[item.key]);
    if (item.key === 'skills') out.push(...String(values.single.skills || '').split(', '));
  }
  return out.filter(v => typeof v === 'string' && v).flatMap(spellings).map(loose);
}

export function findNew(items, values, answers = {}) {
  const seen = new Map();
  for (const raw of items) {
    const item = sortItem(raw);
    if (knownFor(item, values, answers).includes(loose(item.value))) seen.delete(item.id); else seen.set(item.id, item);
  }
  return [...seen.values()];
}

/** Adds entries. Existing ones are only replaced when `replace` is true. */
export function mergeAnswers(existing = {}, items, { replace = false, today } = {}) {
  const merged = { ...existing };
  let added = 0;
  for (const { id, key, question, value, reuse, context } of items) {
    if (merged[id] && (!replace || merged[id].value === value)) continue;
    merged[id] = { key: key || null, question, value, reuse, ...(context && { context }), saved: today || new Date().toISOString().slice(0, 10) };
    added++;
  }
  return { merged, added };
}

/** Lays saved answers over the profile values so the next form gets them. */
export function applyAnswers(values, ...sources) {
  values.answers = {};
  for (const answers of sources)
    for (const [id, a] of Object.entries(answers || {})) {
      if (!a?.reuse) continue;
      if (id.startsWith('q:')) values.answers[id] = a.value; else values.single[id] = a.value;
    }
  return values;
}
