// Reads what is typed, ticked and picked on the page, only when you press Review typed answers.
(() => {
  if (globalThis.PACapture) return;
  const { classify, excluded } = globalThis.PAMatcher;
  const { describe, allControls, visible, textOf } = globalThis.PADom;
  const { choice, customValue, customControls, sensitive } = globalThis.PAControls;
  const SECRET_VALUE = /^\d{3}-\d{2}-\d{4}$|^(\d[ -]?){13,19}$/;

  const JOB = /^job_/, SCHOOL = /^(school|degree|major|grad_year)$/;

  /** Groups work and school fields: the nth "Company" belongs with the nth "Job Title". */
  function grouped() {
    const seen = {}, groups = {}, byElement = new Map();
    for (const el of allControls()) {
      if (!visible(el) || ['radio', 'file', 'hidden'].includes(el.type)) continue;
      if (el.getAttribute('role')) continue;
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

  const item = (question, value, extra) => {
    value = String(value).trim();
    if (!question || SECRET_VALUE.test(value)) return null;
    question = question.replace(/\s*[*✱]\s*$/, '').slice(0, 300);
    if (!value) return null;
    return { question, value: value.slice(0, 8000), ...extra };
  };

  const filledByUs = el => {
    const filled = globalThis.PAState?.filled.get(el);
    return filled === true || (filled !== undefined && filled === el.value);
  };

  /** Radio buttons, checkboxes and switches, native or ARIA. */
  function readChoice(el) {
    const c = choice(el);
    if (!c || c.group.some(filledByUs)) return null;
    // Without your input, leave defaults alone.
    const changed = c.group.some(o => o.getAttribute('role') ? o.getAttribute('aria-checked') === 'true' : o.checked !== o.defaultChecked);
    if (!changed) return null;
    return item(c.question, c.value, { key: c.key });
  }

  /** Custom drop-downs, list boxes and rich text boxes. */
  function readCustom(el) {
    if (!visible(el)) return null;
    const d = { ...describe(el), type: '' }; // a drop-down <button> is not a form button
    const value = customValue(el);
    if (excluded(d) || sensitive(d.label || d.aria || '', value ? [value] : [])) return null;
    return item(d.label || d.aria || d.placeholder, value, { key: classify(d), long: value.length > 120 });
  }

  function read(el, groups) {
    if (!el?.matches || el.disabled || el.readOnly && el.getAttribute('role') !== 'combobox') return null;
    if (el.matches('input[type=radio],input[type=checkbox],[role=radio],[role=checkbox],[role=switch]')) {
      // Styled boxes are often invisible, with only their label showing.
      return visible(el) || [...(el.labels || [])].some(visible) ? readChoice(el) : null;
    }
    if (!el.matches('input,select,textarea') || el.getAttribute('role') === 'combobox') return readCustom(el);
    if (!visible(el) || ['range', 'color'].includes(el.type)) return null;
    const d = describe(el);
    if (excluded(d)) return null;
    let value;
    if (el.tagName === 'SELECT') {
      const picked = [...el.selectedOptions].filter(o => o.value !== '');
      if (picked.every(o => o.defaultSelected || (!el.multiple && el.selectedIndex === 0))) return null;
      value = picked.map(textOf).join('; ');
      if (sensitive(d.label, picked.map(textOf))) return null;
    } else {
      if (el.value === el.defaultValue) return null;
      value = el.value;
    }
    if (filledByUs(el)) return null; // the extension put it there
    const context = groups?.get(el);
    return item(d.label || d.aria || d.placeholder, value,
      { ...(context && { context }), key: classify(d), long: el.tagName === 'TEXTAREA' && value.trim().length > 120 });
  }

  globalThis.PACapture = () => {
    const groups = grouped();
    const all = [...allControls().filter(el => el.getAttribute('role') !== 'combobox'), ...customControls()];
    const items = all.map(el => read(el, groups)).filter(Boolean);
    // Every option of a group gives the same answer; keep one.
    return [...new Map(items.map(i => [`${i.question}|${i.value}`, i])).values()];
  };
})();
