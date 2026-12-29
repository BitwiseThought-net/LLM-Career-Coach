// Reads what you typed, ticked and picked. Runs only after you press Fill or Review on a page.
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
    // An emptied control takes back what was remembered for it.
    if (!value) return { question, remove: true, ...extra };
    return { question, value: value.slice(0, 8000), ...extra };
  };

  const filledByUs = el => {
    const filled = globalThis.PAState?.filled.get(el);
    return filled === true || (filled !== undefined && filled === el.value);
  };

  /** Radio buttons, checkboxes and switches, native or ARIA. */
  function readChoice(el, typed) {
    const c = choice(el);
    if (!c || c.group.some(filledByUs)) return null;
    // Without your input, leave defaults alone.
    const changed = c.group.some(o => o.getAttribute('role') ? o.getAttribute('aria-checked') === 'true' : o.checked !== o.defaultChecked);
    if (!typed && !changed) return null;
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

  function read(el, typed, groups) {
    if (!el?.matches || el.disabled || el.readOnly && el.getAttribute('role') !== 'combobox') return null;
    if (el.matches('input[type=radio],input[type=checkbox],[role=radio],[role=checkbox],[role=switch]')) {
      // Styled boxes are often invisible, with only their label showing.
      return visible(el) || [...(el.labels || [])].some(visible) ? readChoice(el, typed) : null;
    }
    if (!el.matches('input,select,textarea') || el.getAttribute('role') === 'combobox') return readCustom(el);
    if (!visible(el) || ['range', 'color'].includes(el.type)) return null;
    const d = describe(el);
    if (excluded(d)) return null;
    let value;
    if (el.tagName === 'SELECT') {
      const picked = [...el.selectedOptions].filter(o => o.value !== '');
      if (!typed && picked.every(o => o.defaultSelected || (!el.multiple && el.selectedIndex === 0))) return null;
      value = picked.map(textOf).join('; ');
      if (sensitive(d.label, picked.map(textOf))) return null;
    } else {
      if (!typed && el.value === el.defaultValue) return null;
      value = el.value;
    }
    if (filledByUs(el)) return null; // the extension put it there
    const context = groups?.get(el);
    return item(d.label || d.aria || d.placeholder, value,
      { ...(context && { context }), key: classify(d), long: el.tagName === 'TEXTAREA' && value.trim().length > 120 });
  }

  // Remember answers across the steps of a multi-page form (memory only).
  let queue = Promise.resolve();
  function remember(entry) {
    if (!entry || !globalThis.chrome?.storage?.session) return;
    queue = queue.then(async () => {
      const { pending = [] } = await chrome.storage.session.get('pending');
      const rest = pending.filter(p => !(p.host === location.hostname && p.question === entry.question));
      if (!entry.remove) rest.push({ ...entry, host: location.hostname });
      await chrome.storage.session.set({ pending: rest.slice(-300) });
    }).catch(() => {});
  }
  document.addEventListener('change', e => {
    if (e.isTrusted) remember(read(e.composedPath()[0], true, grouped()));
  }, true);

  // Custom widgets raise no change event, so watch what was clicked or left.
  let dropdown = null;
  const WIDGET = '[role=combobox],button[aria-haspopup=listbox],[role=listbox],[role=radio],[role=checkbox],[role=switch],[contenteditable=true],[contenteditable=""]';
  const widgetOf = e => e.composedPath().find(n => n.matches?.(WIDGET));
  const later = el => setTimeout(() => remember(read(el, true)), 150); // after the page updates itself
  document.addEventListener('focusin', e => {
    const el = widgetOf(e);
    if (el && el.matches('[role=combobox],button[aria-haspopup=listbox]')) dropdown = el;
  }, true);
  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const el = widgetOf(e);
    if (e.composedPath().some(n => n.matches?.('[role=option]'))) {
      const list = e.composedPath().find(n => n.matches?.('[role=listbox]'));
      const owner = list?.id && document.querySelector(`[aria-controls~="${CSS.escape(list.id)}"],[aria-owns~="${CSS.escape(list.id)}"]`);
      const target = owner || dropdown || list;
      if (target) later(target);
    } else if (el?.matches('[role=combobox],button[aria-haspopup=listbox]')) dropdown = el;
    else if (el?.matches('[role=radio],[role=checkbox],[role=switch]') && !el.matches('input')) later(el);
  }, true);
  document.addEventListener('focusout', e => {
    const el = e.composedPath()[0];
    if (e.isTrusted && el?.isContentEditable) remember(read(el, true));
  }, true);

  globalThis.PACapture = () => {
    const groups = grouped();
    const all = [...allControls().filter(el => el.getAttribute('role') !== 'combobox'), ...customControls()];
    const items = all.map(el => read(el, false, groups)).filter(i => i && !i.remove);
    // Every option of a group gives the same answer; keep one.
    return [...new Map(items.map(i => [`${i.question}|${i.value}`, i])).values()];
  };
})();
