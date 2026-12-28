// Reads what you typed. Runs only after you press Fill or Review on a page.
(() => {
  if (globalThis.PACapture) return;
  const { classify, excluded } = globalThis.PAMatcher;
  const { describe, labelFor, questionOf, allControls, visible, textOf } = globalThis.PADom;
  const SECRET_VALUE = /^\d{3}-\d{2}-\d{4}$|^(\d[ -]?){13,19}$/;

  const JOB = /^job_/, SCHOOL = /^(school|degree|major|grad_year)$/;

  /** Groups work and school fields: the nth "Company" belongs with the nth "Job Title". */
  function grouped() {
    const seen = {}, groups = {}, byElement = new Map();
    for (const el of allControls()) {
      if (!visible(el) || ['radio', 'file', 'hidden'].includes(el.type)) continue;
      const d = describe(el);
      const key = !excluded({ ...d, type: d.type === 'checkbox' ? 'text' : d.type }) && classify(d);
      if (!key || !(JOB.test(key) || SCHOOL.test(key))) continue;
      const slot = key + (/month/i.test(`${d.label}${d.name}${d.id}`) ? 'm' : 'y');
      const n = seen[slot] = (seen[slot] ?? -1) + 1;
      const context = groups[`${JOB.test(key) ? 'job' : 'school'}${n}`] ||= {};
      byElement.set(el, context);
      const value = d.type === 'checkbox' ? '' : el.tagName === 'SELECT' ? (el.value ? textOf(el.selectedOptions[0]) : '') : el.value.trim();
      if (value) context[key] = context[key] ? `${context[key]} ${value}` : value;
    }
    return byElement;
  }

  function read(el, typed, groups) {
    if (el.disabled || el.readOnly || !el.matches?.('input,select,textarea') || !visible(el)) return null;
    const d = describe(el);
    if (excluded(d)) return null;
    let question = d.label || d.aria || d.placeholder;
    let value;
    if (d.type === 'radio') {
      question = questionOf(el);
      if (!el.checked || (!typed && el.defaultChecked)) return null;
      value = labelFor(el) || el.value;
      if (excluded({ label: question })) return null;
    } else if (el.tagName === 'SELECT') {
      const o = el.selectedOptions[0];
      if (!o || !el.value || (!typed && (o.defaultSelected || el.selectedIndex === 0))) return null;
      value = textOf(o);
    } else {
      if (!typed && el.value === el.defaultValue) return null;
      value = el.value;
    }
    const filled = globalThis.PAState?.filled.get(el);
    if (filled === true || filled === el.value) return null; // the extension put it there
    value = String(value).trim();
    if (!question || !value || SECRET_VALUE.test(value)) return null;
    const context = groups?.get(el);
    return {
      ...(context && { context }),
      key: classify(d.type === 'radio' ? { label: question, type: 'radio' } : d),
      question: question.replace(/\s*[*✱]\s*$/, '').slice(0, 300),
      value: value.slice(0, 8000),
      long: el.tagName === 'TEXTAREA' && value.length > 120
    };
  }

  // Remember typed values across the steps of a multi-page form (memory only).
  let queue = Promise.resolve();
  document.addEventListener('change', e => {
    const item = e.isTrusted && read(e.composedPath()[0], true, grouped());
    if (!item || !globalThis.chrome?.storage?.session) return;
    queue = queue.then(async () => {
      const { pending = [] } = await chrome.storage.session.get('pending');
      const rest = pending.filter(p => !(p.host === location.hostname && p.question === item.question && p.key === item.key));
      await chrome.storage.session.set({ pending: [...rest, { ...item, host: location.hostname }].slice(-300) });
    }).catch(() => {});
  }, true);

  globalThis.PACapture = () => {
    const groups = grouped();
    return allControls().map(el => read(el, false, groups)).filter(Boolean);
  };
})();
