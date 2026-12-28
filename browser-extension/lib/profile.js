// Turns a profile.json (LLM-Career-Coach layout) into the values a form can ask for.
const canonical = s => String(s || '').replace(/\bDocusign\b/g, 'DocuSign');

export function listVariants(profile, files = []) {
  const set = new Set(['GENERIC']);
  for (const f of files) { const p = f.split('/'); if (p.length === 3) set.add(p[1]); }
  for (const k of Object.keys(profile.summary_variants || {}))
    if ((profile.work_experience || []).some(j => j.title_by_variant?.[k])) set.add(k);
  return [...set];
}

/** "2024-03" -> "03/2024"; "Present" stays; bare years stay. */
export function monthYear(d) {
  const m = /^(\d{4})-(\d{2})/.exec(d || '');
  return m ? `${m[2]}/${m[1]}` : (d || '');
}

/** Case-insensitive lookup that also ignores spaces and underscores. */
function pick(obj, ...names) {
  const norm = k => k.toLowerCase().replace(/[\s_-]/g, '');
  for (const n of names)
    for (const [k, v] of Object.entries(obj || {}))
      if (norm(k) === norm(n) && v) return String(v);
  return '';
}

export function buildValues(profile, variant = 'GENERIC', extras = {}, coverLetter = '') {
  const pi = profile.personal_info || {};
  const full = pick(pi, 'full_name');
  const parts = full.trim().split(/\s+/);
  const [city = '', state = ''] = pick(pi, 'location').split(',').map(s => s.trim());

  const experience = (profile.work_experience || []).map(j => ({
    job_company: canonical(j.company),
    job_title: j.title_by_variant?.[variant] || j.title_by_variant?.GENERIC ||
      Object.values(j.title_by_variant || {})[0] || j.title || '',
    job_start: j.start_date || '',
    job_end: j.end_date || '',
    job_current: /present/i.test(j.end_date || ''),
    job_location: j.location || '',
    job_description: canonical((j.bullets || []).map(b => `- ${b.text || b}`).join('\n'))
  }));

  const education = (profile.education || []).map(e => ({
    school: pick(e, 'institution', 'school'),
    degree: pick(e, 'degree'),
    major: pick(e, 'field of study', 'major', 'concentration'),
    grad_year: pick(e, 'graduation date', 'end_date')
  }));

  const current = experience.find(j => j.job_current) || experience[0] || {};
  const skills = [...new Set(Object.entries(profile.skills || {})
    .filter(([k, v]) => Array.isArray(v) && k !== 'soft_skills')
    .flatMap(([, v]) => v))];
  const block = profile.cover_letter_building_blocks || {};

  const single = {
    full_name: full,
    first_name: parts[0] || '',
    middle_name: parts.length > 2 ? parts.slice(1, -1).join(' ') : '',
    last_name: parts.length > 1 ? parts.at(-1) : '',
    preferred_name: parts[0] || '',
    email: pick(pi, 'email'),
    phone: pick(pi, 'phone'),
    city, state,
    location: pick(pi, 'location'),
    linkedin: pick(pi, 'linkedin'),
    github: pick(pi, 'github'),
    portfolio: pick(pi, 'portfolio', 'website'),
    orcid: pick(pi, 'orcid'),
    current_company: current.job_company || '',
    current_title: current.job_title || '',
    years_experience: profile.summary_building_blocks?.years_experience || '',
    summary: canonical(profile.summary_variants?.[variant] || profile.summary_variants?.GENERIC || ''),
    skills: skills.join(', '),
    cover_letter: (coverLetter || block.generic_fallback_template?.body || '').trim()
  };

  // Answers typed into Settings (never stored in the public repo) win over profile data.
  for (const [k, v] of Object.entries(extras)) if (v) single[k] = v;
  return { single, experience, education };
}
