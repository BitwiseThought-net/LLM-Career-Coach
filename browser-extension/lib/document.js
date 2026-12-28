// New answers laid out like profile.json, so a person or an LLM can merge them.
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
const GROUPED = /^(job_|school$|degree$|major$|grad_year$)/;

function entries(items, pattern, shape) {
  const groups = new Map();
  for (const item of items.filter(i => pattern.test(i.key || ''))) {
    const context = item.context || { [item.key]: item.value };
    groups.set(JSON.stringify(context), context);
  }
  return [...groups.values()].map(shape);
}

const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v && (!Array.isArray(v) || v.length)));

export function profileAdditions(items, today = new Date().toISOString().slice(0, 10)) {
  const personal_info = {}, answers = {}, skills = [];
  for (const { id, key, question, value } of items) {
    if (PERSONAL[key]) personal_info[PERSONAL[key]] = value;
    else if (key === 'skills') skills.push(...value.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean));
    else if (!GROUPED.test(key || '')) answers[id] = { question, value: DATE.test(key) ? isoMonth(value) : value };
  }
  return compact({
    meta: {
      purpose: 'New data entered in job applications, to merge into a profile knowledge base. May contain private data.',
      last_updated: today,
      merge_rules: [
        'Merge non-destructively: only add. Never delete or overwrite existing content; report conflicts to the user.',
        'Sections use the same names as profile.json. Match work_experience by company and start_date, education by institution and degree.',
        'These values were typed into forms and are not verified. Do not invent details around them.',
        'application_answers are form questions and answers, not resume content. Do not put them in a resume or README.'
      ]
    },
    personal_info: compact(personal_info),
    work_experience: entries(items, /^job_/, c => compact({
      company: c.job_company, title_by_variant: c.job_title && { GENERIC: c.job_title },
      start_date: isoMonth(c.job_start), end_date: isoMonth(c.job_end), location: c.job_location,
      bullets: (c.job_description || '').split('\n').map(t => t.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean)
        .map(text => ({ text, themes: [], skills: [] }))
    })),
    education: entries(items, /^(school|degree|major|grad_year)$/, c => compact({
      institution: c.school, degree: c.degree, 'field of study': c.major, 'graduation date': isoMonth(c.grad_year)
    })),
    skills: skills.length ? { from_job_applications: [...new Set(skills)] } : null,
    application_answers: Object.keys(answers).length ? { answers } : null
  });
}
