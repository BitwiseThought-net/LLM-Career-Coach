// The files kept in the private repo, laid out like profile.json so an LLM can read and merge them.
const DATE = /^(job_start|job_end|grad_year)$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "03/2024", "March 2024" or "3 2024" -> "2024-03". Anything unclear is kept as typed. */
export function isoMonth(v) {
  const s = String(v || '').trim();
  let m = /^(\d{1,2})[\/\- ](\d{4})$/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = /^([a-z]{3,})\.? (\d{4})$/i.exec(s);
  const n = m ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1 : 0;
  return n ? `${m[2]}-${String(n).padStart(2, '0')}` : s;
}

// Extension field name -> profile.json personal_info key.
const PERSONAL = { full_name: 'full_name', first_name: 'first_name', middle_name: 'middle_name', last_name: 'last_name',
  preferred_name: 'preferred_name', email: 'email', phone: 'Phone', linkedin: 'LinkedIn', github: 'Github',
  portfolio: 'Portfolio', orcid: 'ORCID', location: 'location', street: 'street', city: 'city', state: 'state',
  postal_code: 'postal_code', country: 'country' };
const PREFERENCES = ['salary', 'work_authorized', 'needs_sponsorship', 'relocate', 'start_availability'];

function entries(answers, pattern, shape) {
  const groups = new Map();
  for (const [id, a] of Object.entries(answers)) {
    if (!pattern.test(a.key || '')) continue;
    const context = a.context || { [a.key]: a.value };
    groups.set(JSON.stringify(context) || id, context);
  }
  return [...groups.values()].map(shape);
}

const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v && (!Array.isArray(v) || v.length)));

/** The public-safe subset in profile.json's own shape. */
export function profileAdditions(answers, today) {
  const safe = Object.fromEntries(Object.entries(answers).filter(([, a]) => a.public_merge === 'yes'));
  const personal_info = {}, other = {}, skills = [];
  for (const [id, a] of Object.entries(safe)) {
    if (PERSONAL[a.key]) personal_info[PERSONAL[a.key]] = a.value;
    else if (a.key === 'skills') skills.push(...a.value.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean));
    else if (!/^(job_|school$|degree$|major$|grad_year$)/.test(a.key || '')) other[id] = { question: a.question, value: a.value };
  }
  return compact({
    meta: {
      purpose: 'Candidate additions for a PUBLIC profile.json, collected from job application forms. Contains no data marked private.',
      last_updated: today,
      merge_rules: [
        'Merge non-destructively: only add. Never delete or overwrite existing profile.json content; report conflicts to the user instead.',
        'Sections here use the same names as profile.json. Match work_experience by company and start_date, and education by institution and degree.',
        'These values were typed by the user into forms and are not verified. Do not invent bullets, dates, titles or skills around them.',
        'work_experience and education entries may be partial or may restate an existing entry in other words; merge, do not duplicate.',
        'skills.from_job_applications is a holding list: move each skill to the best existing category, and ask which role it was used in.',
        'application_answers are form questions and answers, not resume content.'
      ]
    },
    personal_info: compact(personal_info),
    work_experience: entries(safe, /^job_/, c => compact({
      company: c.job_company, title_by_variant: c.job_title && { GENERIC: c.job_title },
      start_date: isoMonth(c.job_start), end_date: isoMonth(c.job_end), location: c.job_location,
      bullets: (c.job_description || '').split('\n').map(t => t.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean)
        .map(text => ({ text, themes: [], skills: [] }))
    })),
    education: entries(safe, /^(school|degree|major|grad_year)$/, c => compact({
      institution: c.school, degree: c.degree, 'field of study': c.major, 'graduation date': isoMonth(c.grad_year)
    })),
    skills: skills.length ? { from_job_applications: [...new Set(skills)] } : null,
    application_answers: Object.keys(other).length ? { answers: other } : null
  });
}

/** The complete private file. `answers` is the source of truth; the other sections are rebuilt from it. */
export function privateDocument(existing, items, today = new Date().toISOString().slice(0, 10)) {
  const answers = { ...existing?.answers };
  for (const { id, key, question, value, category, reuse, context } of items)
    answers[id] = {
      key: key || null, question, value: DATE.test(key) ? isoMonth(value) : value, category,
      public_merge: category === 'profile' ? 'yes' : category === 'private' ? 'never' : 'ask',
      reuse, ...(context && { context }), saved: today
    };
  const pickKeys = keys => Object.fromEntries(Object.values(answers).filter(a => keys.includes(a.key) && a.category === 'private')
    .map(a => [PERSONAL[a.key] || a.key, a.value]));
  return {
    ...existing,
    meta: {
      purpose: 'PRIVATE job application data. Do not copy into a public repository or a generated resume unless the rules below allow it.',
      schema_version: 1,
      last_updated: today,
      merge_rules: {
        source_of_truth: 'answers',
        'public_merge=yes': 'May be added to a public profile.json. profile_additions.json already holds exactly these.',
        'public_merge=ask': 'Ask the user about each one before adding it anywhere public.',
        'public_merge=never': 'Never add to a public file, resume, cover letter or prompt output.',
        method: 'Non-destructive: only add. Do not overwrite existing profile.json content or invent details.'
      }
    },
    personal_info: pickKeys(Object.keys(PERSONAL)),
    application_preferences: pickKeys(PREFERENCES),
    answers
  };
}
