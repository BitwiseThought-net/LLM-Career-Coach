// Decides what a form field is asking for. Pure functions, so they can be tested in Node.
(() => {
  // Fields this extension must never touch.
  const NEVER = /password|passcode|social security|\bssn\b|national id|passport|date of birth|birth ?date|\bdob\b|\bgender\b|\bsex\b|pronoun|\brace\b|ethnic|hispanic|latino|veteran|disabilit|sexual orientation|transgender|criminal|convicted|felony|captcha|signature|credit card|routing number|bank account/;
  // Questions about other people.
  const OTHERS = /\breference|\breferr|\breferee|emergency|recruiter|hiring manager|manager'?s? (name|email|phone)|supervisor/;

  const AUTOCOMPLETE = {
    name: 'full_name', 'given-name': 'first_name', 'additional-name': 'middle_name',
    'family-name': 'last_name', nickname: 'preferred_name', email: 'email', tel: 'phone',
    'tel-national': 'phone', 'address-level2': 'city', 'address-level1': 'state',
    'postal-code': 'postal_code', 'street-address': 'street', 'address-line1': 'street',
    country: 'country', 'country-name': 'country'
  };

  // Order matters: specific questions come before general words.
  const RULES = [
    ['needs_sponsorship', /sponsor/],
    ['work_authorized', /(authori[sz]ed|eligible|legally (able|permitted|allowed)|right) to work|work authori[sz]ation/],
    ['salary', /salary|compensation|pay expectation|desired pay/],
    ['start_availability', /notice period|available (to )?start|availability|earliest start|when (can|could) you start/],
    ['relocate', /relocat/],
    ['how_heard', /how did you (hear|find)|hear about (us|this)/],
    ['cover_letter', /cover ?letter/],
    ['first_name', /first ?name|given ?name|\bfname\b/],
    ['middle_name', /middle ?(name|initial)/],
    ['last_name', /last ?name|family ?name|surname|\blname\b/],
    ['preferred_name', /preferred (first )?name|nick ?name/],
    ['email', /e ?mail/],
    ['phone_ext', /phone ext|\bextension\b/],
    ['phone_type', /phone (device )?type/],
    ['phone_country', /(country|dial(ing)?) (phone )?code|phone code/],
    ['phone', /phone|mobile (number|no)|telephone|\btel\b|contact number/],
    ['linkedin', /linked ?in/],
    ['github', /git ?hub/],
    ['orcid', /orcid/],
    ['portfolio', /portfolio|personal (web ?)?site|website|web ?page|other url/],
    ['years_experience', /years.{0,40}experience|experience.{0,20}years/],
    ['current_company', /(current|most recent|present) (company|employer|organi[sz]ation)/],
    ['current_title', /(current|most recent|present) (job )?(title|position|role)|^headline$/],
    ['school', /\bschool\b|university|college|institution/],
    ['degree', /\bdegree\b|education level|level of education/],
    ['major', /\bmajor\b|field of study|discipline|area of study/],
    ['grad_year', /grad(uation)? ?(year|date)|year (of )?graduat/],
    ['job_company', /company( name)?$|^company\b|employer|organi[sz]ation name/],
    ['job_title', /job ?title|position title|^title$|role title/],
    ['job_current', /currently (work|employed)|i work here|current (job|position|role)/],
    ['job_description', /(role|job|work|position) ?description|responsibilit|^description$|duties/],
    ['postal_code', /postal ?code|zip( ?code)?/],
    ['street', /street|address( line)? ?1?$/],
    ['city', /\bcity\b|\btown\b/],
    ['state', /^state\b|state ?\/ ?province|\bprovince\b|state of residence/],
    ['country', /\bcountry\b/],
    ['location', /^(current )?location\b|where (are you|do you) (located|based|live)/],
    ['summary', /professional summary|^summary$|about (you|yourself)|tell us about yourself/],
    ['skills', /^(technical |key )?skills\b/],
    ['full_name', /^(your |full |legal )?(full |legal )?name$|full ?name|legal name/]
  ];

  const clean = s => String(s || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-.\[\]]+/g, ' ')
    .replace(/[*✱:]|\((required|optional)\)|\brequired\b/gi, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();

  // Also never recorded when you type them.
  const SECRET = /tax ?id|driver'?s? ?licen|security (question|answer)|verification code|one time|\botp\b|\bcvv\b|\bpin\b|api ?key|secret|token|marital|religio/;

  function excluded(d) {
    if (['password', 'hidden', 'submit', 'button', 'reset', 'image', 'search', 'file'].includes(d.type)) return true;
    if (/(^| )(cc-|one-time-code|current-password|new-password|bday|sex)/.test(d.autocomplete || '')) return true;
    const own = [d.label, d.aria, d.placeholder, d.name, d.id, d.automation].map(clean).join(' | ');
    const section = clean(d.section);
    return [NEVER, OTHERS].some(re => re.test(own) || re.test(section)) || SECRET.test(own);
  }

  /** d = {label, aria, placeholder, name, id, automation, autocomplete, section, type} */
  function classify(d) {
    if (['password', 'hidden', 'submit', 'button', 'reset', 'image', 'search'].includes(d.type)) return null;
    const texts = [d.label, d.aria, d.placeholder].map(clean).filter(Boolean);
    const attrs = [d.name, d.id, d.automation].map(clean).filter(Boolean);
    const all = [...texts, ...attrs].join(' | ');
    const section = clean(d.section);
    if (NEVER.test(all) || NEVER.test(section) || OTHERS.test(all) || OTHERS.test(section)) return null;

    const inJob = /experience|employment|work history/.test(section) || /work experience|employment/.test(all);
    const inSchool = /education/.test(section) || /education/.test(all);
    if (inJob) {
      for (const t of [...texts, ...attrs]) {
        if (/^(start date|from|date from)\b|\bstart date$/.test(t)) return 'job_start';
        if (/^(end date|to|date to)\b|\bend date$/.test(t)) return 'job_end';
        if (/^location$/.test(t)) return 'job_location';
      }
    }
    if (inSchool && texts.some(t => /^(end date|to)\b|graduat/.test(t))) return 'grad_year';

    const token = String(d.autocomplete || '').trim().split(/\s+/).pop();
    if (AUTOCOMPLETE[token]) return AUTOCOMPLETE[token];

    // Visible wording is more trustworthy than internal attribute names.
    for (const group of [texts, attrs]) {
      for (const t of group) {
        // A long question only counts for the screening rules at the top of the list.
        const rules = t.length > 70
          ? RULES.filter(([k]) => ['needs_sponsorship', 'work_authorized', 'relocate', 'salary', 'start_availability', 'how_heard', 'years_experience'].includes(k))
          : RULES;
        const hit = rules.find(([, re]) => re.test(t));
        if (hit) return hit[0];
      }
    }
    if (d.type === 'email') return 'email';
    if (d.type === 'tel') return 'phone';
    return null;
  }

  globalThis.PAMatcher = { classify, clean, excluded };
})();
