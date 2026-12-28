// Injected into the application page when you press "Fill". Never clicks Submit.
(() => {
  const { classify, clean, excluded } = globalThis.PAMatcher;
  const EXPERIENCE = ['job_company', 'job_title', 'job_start', 'job_end', 'job_current', 'job_location', 'job_description'];
  const EDUCATION = ['school', 'degree', 'major', 'grad_year'];
  const state = globalThis.PAState ||= { undo: [], filled: new WeakMap() };

  const savedId = q => `q:${String(q || '').replace(/\s*[*✱]\s*$/, '').slice(0, 300).toLowerCase().replace(/\s+/g, ' ').trim()}`;
  const textOf = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();

  function labelFor(el) {
    const root = el.getRootNode();
    const byIds = (el.getAttribute('aria-labelledby') || '').split(/\s+/)
      .map(id => id && textOf(root.getElementById?.(id))).filter(Boolean).join(' ');
    if (el.labels?.length) {
      const copy = el.labels[0].cloneNode(true);
      copy.querySelectorAll('input,select,textarea').forEach(n => n.remove());
      if (textOf(copy)) return textOf(copy);
    }
    if (byIds) return byIds;
    // Fall back to a label sitting next to the field in the same small wrapper.
    for (let p = el.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
      if (p.querySelectorAll('input,select,textarea').length > 1) break;
      const l = p.querySelector('label, .label, [class*="label" i]');
      if (l && !l.contains(el)) return textOf(l);
    }
    return '';
  }

  /** Heading or legend that introduces the block containing this field. */
  function sectionOf(el) {
    const out = [];
    const legend = el.closest('fieldset')?.querySelector('legend');
    if (legend) out.push(textOf(legend));
    const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,[role="heading"]')]
      .filter(h => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (heads.length) out.push(textOf(heads.at(-1)));
    return out.join(' ').slice(0, 120);
  }

  const describe = el => ({
    label: labelFor(el).slice(0, 300),
    aria: el.getAttribute('aria-label'),
    placeholder: el.getAttribute('placeholder'),
    name: el.getAttribute('name'),
    id: el.id,
    automation: el.getAttribute('data-automation-id'),
    autocomplete: el.getAttribute('autocomplete'),
    section: sectionOf(el),
    type: (el.type || '').toLowerCase()
  });

  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

  // Use the native setter so React, Vue and Angular notice the change.
  function setNative(el, prop, value) {
    const proto = Object.getPrototypeOf(el);
    Object.getOwnPropertyDescriptor(proto, prop).set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur'));
  }

  function mark(el) {
    state.undo.push({ el, outline: el.style.outline });
    el.style.outline = '2px solid #e8a100';
  }

  const US_STATES = Object.fromEntries('AL:Alabama,AK:Alaska,AZ:Arizona,AR:Arkansas,CA:California,CO:Colorado,CT:Connecticut,DE:Delaware,DC:District of Columbia,FL:Florida,GA:Georgia,HI:Hawaii,ID:Idaho,IL:Illinois,IN:Indiana,IA:Iowa,KS:Kansas,KY:Kentucky,LA:Louisiana,ME:Maine,MD:Maryland,MA:Massachusetts,MI:Michigan,MN:Minnesota,MS:Mississippi,MO:Missouri,MT:Montana,NE:Nebraska,NV:Nevada,NH:New Hampshire,NJ:New Jersey,NM:New Mexico,NY:New York,NC:North Carolina,ND:North Dakota,OH:Ohio,OK:Oklahoma,OR:Oregon,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,SD:South Dakota,TN:Tennessee,TX:Texas,UT:Utah,VT:Vermont,VA:Virginia,WA:Washington,WV:West Virginia,WI:Wisconsin,WY:Wyoming'.split(',').map(p => p.split(':')));
  const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];

  function candidates(key, value) {
    const v = String(value);
    if (key === 'state') return [v, US_STATES[v.toUpperCase()]].filter(Boolean);
    if (key === 'country' && /^(us|usa|united states.*)$/i.test(v)) return [v, 'United States', 'United States of America', 'US', 'USA'];
    if (key === 'degree') {
      if (/bachelor/i.test(v)) return [v, "Bachelor's Degree", "Bachelor's", 'Bachelors', 'Bachelor of Science', 'BS'];
      if (/master/i.test(v)) return [v, "Master's Degree", "Master's", 'Masters'];
    }
    return [v];
  }

  function chooseOption(el, key, value) {
    const opts = [...el.options].filter(o => o.value !== '');
    const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const wanted = candidates(key, value).map(norm);
    return opts.find(o => wanted.includes(norm(o.text)) || wanted.includes(norm(o.value)))
      // "Yes" may be spelled out as "Yes, I am authorized..."
      || (/^(yes|no)$/i.test(value) && opts.find(o => new RegExp(`^${value}\\b`, 'i').test(o.text.trim())));
  }

  /** Splits or reformats a YYYY-MM date for whatever kind of control is asking. */
  function dateValue(el, d, raw) {
    const m = /^(\d{4})(?:-(\d{2}))?/.exec(raw);
    if (!m) return /present/i.test(raw) ? '' : raw;
    const [, year, month] = m;
    const hint = clean(`${d.label} ${d.name} ${d.id} ${d.placeholder}`);
    if (el.type === 'month') return month ? `${year}-${month}` : '';
    if (el.type === 'date') return ''; // the profile has no day, so do not invent one
    if (/\bmonth\b/.test(hint) && !/year|yyyy/.test(hint)) {
      if (!month) return '';
      if (el.tagName === 'SELECT') {
        const name = MONTHS[Number(month) - 1];
        const o = [...el.options].find(o => [name, name.slice(0, 3), month, String(Number(month))].includes(o.text.trim().toLowerCase()));
        return o ? o.text : '';
      }
      return month;
    }
    if (/\byear\b/.test(hint) && !/month|\bmm\b/.test(hint)) return year;
    return month ? `${month}/${year}` : year;
  }

  function fit(el, value) {
    const max = el.maxLength;
    if (!(max > 0) || value.length <= max) return value;
    const cut = value.slice(0, max);
    const stop = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. ') + 1, cut.lastIndexOf(', '));
    return (stop > max / 2 ? cut.slice(0, stop) : cut).trim();
  }

  function setRadio(radios, value) {
    if (radios.some(r => r.checked)) return false;
    const want = String(value).toLowerCase();
    const hit = radios.find(r => clean(labelFor(r)) === want || r.value.toLowerCase() === want)
      || (/^(yes|no)$/.test(want) && radios.find(r => new RegExp(`^${want}\\b`).test(clean(labelFor(r)))));
    if (!hit) return false;
    state.undo.push({ el: hit, radio: true });
    hit.click();
    state.filled.set(hit, true);
    hit.closest('label')?.style.setProperty('outline', '2px solid #e8a100');
    return true;
  }

  function attach(el, file) {
    if (!file || el.files.length) return false;
    const bytes = Uint8Array.from(atob(file.base64), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], file.name, { type: file.type }));
    el.files = dt.files;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    mark(el);
    return true;
  }

  function allControls(root = document, out = []) {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches('input,select,textarea')) out.push(el);
      if (el.shadowRoot) allControls(el.shadowRoot, out);
    }
    return out;
  }

  function questionOf(radio) {
    return textOf(radio.closest('fieldset')?.querySelector('legend'))
      || textOf(document.getElementById(radio.closest('[role="radiogroup"]')?.getAttribute('aria-labelledby')));
  }

  globalThis.PADom = { describe, labelFor, questionOf, allControls, visible, textOf };

  globalThis.PAFill = ({ values, files }) => {
    const report = { filled: [], skipped: [] };
    const seen = {};
    const radioGroups = new Map();
    const note = (list, d, key) => list.push((d.label || d.aria || d.placeholder || d.name || key).slice(0, 60));

    for (const el of allControls()) {
      if (el.disabled || el.readOnly) continue;
      const d = describe(el);

      if (d.type === 'file') {
        const hint = clean([d.label, d.aria, d.name, d.id, d.automation, d.section].join(' '));
        const kind = /cover ?letter/.test(clean(`${d.label} ${d.name} ${d.id}`)) ? 'cover'
          : /resume|résumé|\bcv\b/.test(hint) ? 'resume' : null;
        if (kind && attach(el, files?.[kind])) note(report.filled, d, kind);
        continue;
      }
      if (!visible(el)) continue;

      if (d.type === 'radio') {
        const g = `${el.form ? [...document.forms].indexOf(el.form) : -1}:${el.name}`;
        if (!radioGroups.has(g)) radioGroups.set(g, []);
        radioGroups.get(g).push(el);
        continue;
      }

      // A question saved from an earlier application, matched by its wording.
      const saved = savedId(d.label || d.aria || d.placeholder);
      const key = classify(d) || (!excluded(d) && values.answers?.[saved] ? saved : null);
      if (!key) continue;

      // The nth "Company" field gets the nth job, and so on. Month and year halves
      // of one date share a position.
      let value;
      const list = EXPERIENCE.includes(key) ? values.experience : EDUCATION.includes(key) ? values.education : null;
      if (list) {
        const half = /month/i.test(`${d.label}${d.name}${d.id}`) ? 'm' : 'y';
        const slot = /_(start|end)$|grad_year/.test(key) ? key + half : key;
        const n = seen[slot] = (seen[slot] ?? -1) + 1;
        value = list[n]?.[key];
      } else value = key.startsWith('q:') ? values.answers[key] : values.single[key];

      if (d.type === 'checkbox') {
        if (key === 'job_current' && value === true && !el.checked) {
          state.undo.push({ el, radio: true }); el.click(); note(report.filled, d, key);
        }
        continue;
      }
      if (el.tagName !== 'SELECT' && el.value.trim()) continue; // never overwrite
      if (el.tagName === 'SELECT' && el.selectedIndex > 0 && el.value) continue;
      // Custom dropdowns need a real click on an option.
      if (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete')) { note(report.skipped, d, key); continue; }

      if (/_(start|end)$|grad_year/.test(key) && value) value = dateValue(el, d, value);
      if (value === undefined || value === '') { note(report.skipped, d, key); continue; }
      if (el.type === 'number') value = String(value).replace(/[^\d.]/g, '');

      if (el.tagName === 'SELECT') {
        const o = chooseOption(el, key, value);
        if (!o) { note(report.skipped, d, key); continue; }
        mark(el); setNative(el, 'value', o.value);
      } else {
        mark(el); setNative(el, 'value', fit(el, String(value)));
        if (!el.value) { note(report.skipped, d, key); continue; }
      }
      state.filled.set(el, el.value);
      note(report.filled, d, key);
    }

    for (const radios of radioGroups.values()) {
      const question = questionOf(radios[0]);
      if (!question) continue;
      const key = classify({ label: question, type: 'radio' });
      const saved = values.answers?.[savedId(question)];
      const value = ['work_authorized', 'needs_sponsorship', 'relocate'].includes(key) ? values.single[key]
        : !excluded({ label: question }) ? saved : undefined;
      if (value === undefined) continue;
      const d = { label: question };
      if (value && setRadio(radios, value)) note(report.filled, d, key);
      else if (!radios.some(r => r.checked)) note(report.skipped, d, key);
    }
    return report;
  };

  globalThis.PAUndo = () => {
    let n = 0;
    for (const { el, outline, radio } of state.undo.reverse()) {
      if (radio) { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); }
      else {
        if (el.type === 'file') el.value = '';
        else if (el.tagName === 'SELECT') setNative(el, 'selectedIndex', 0);
        else setNative(el, 'value', '');
        el.style.outline = outline;
      }
      n++;
    }
    state.undo = [];
    return n;
  };
})();
