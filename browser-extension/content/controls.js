// Checkboxes, radio groups and custom (ARIA) widgets: what is being asked, and what was picked.
(() => {
  if (globalThis.PAControls) return;
  const { clean, excluded, classify } = globalThis.PAMatcher;
  const { labelFor, textOf } = globalThis.PADom;

  // Agreements are the applicant's to give each time: never recorded, never ticked.
  const CONSENT = /\bi (agree|accept|consent|certify|acknowledge|confirm|understand|attest|have read)\b|\b(agree|consent) to\b|terms (of|and)|privacy (policy|notice)|background check|by (checking|submitting|clicking)|opt[- ]?in|subscribe|newsletter|marketing|job alerts/i;
  // Answers that give away a demographic question, however the question is worded.
  const DEMOGRAPHIC = /^(male|female|man|woman|non[- ]?binary|transgender|asian|white|black( or african american)?|heterosexual|straight|gay|lesbian|bisexual)\b|hispanic|latino|american indian|alaska native|pacific islander|two or more races|protected veteran|prefer not to (say|answer|disclose)|decline to (self[- ]?)?(identify|answer)|(do not|don'?t) (wish|want) to (answer|identify|disclose)/i;
  // A tick or a radio button can only answer these profile questions; "Email me" is not an e-mail address.
  const CHOICE_KEYS = ['work_authorized', 'needs_sponsorship', 'relocate', 'skills', 'degree', 'how_heard', 'years_experience'];

  const BOXES = 'fieldset,[role="group"],[role="radiogroup"]';
  const ANY_CONTROL = 'input:not([type=hidden]),select,textarea,[role="radio"],[role="checkbox"],[role="combobox"]';
  const checkedOf = el => el.getAttribute('role') ? el.getAttribute('aria-checked') === 'true' : el.checked;
  const kindOf = el => el.getAttribute('role') === 'switch' ? 'checkbox' : el.getAttribute('role') || el.type;
  const optionText = el => (el.getAttribute('role') ? el.getAttribute('aria-label') || textOf(el) : labelFor(el) || el.value).trim();

  /** The radio buttons or checkboxes that answer the same question as `el`. */
  function groupOf(el) {
    const kind = kindOf(el);
    const root = el.getRootNode();
    const same = scope => [...scope.querySelectorAll(`input[type="${kind}"],[role="${kind}"]`)];
    const box = el.closest(BOXES);
    const boxed = box && [...box.querySelectorAll(ANY_CONTROL)].every(c => kindOf(c) === kind) ? same(box) : [];
    const named = el.name ? same(el.form || root).filter(c => c.name === el.name) : [];
    const [first, second] = kind === 'radio' ? [named, boxed] : [boxed, named];
    return first.length > 1 ? first : second.length > 1 ? second : [el];
  }

  const byIds = (el, ids) => (ids || '').split(/\s+/).map(id => id && textOf(el.getRootNode().getElementById?.(id))).filter(Boolean).join(' ');

  /** The wording above a set of options. */
  function questionFor(group) {
    const [first] = group;
    const box = first.closest(BOXES);
    if (box && group.every(c => box.contains(c))) {
      const named = textOf(box.querySelector(':scope > legend')) || byIds(box, box.getAttribute('aria-labelledby')) || box.getAttribute('aria-label');
      if (named) return named;
    }
    // No proper group heading: look just above the smallest wrapper holding every option.
    const optionLabels = new Set(group.flatMap(c => [...(c.labels || [])]));
    for (let p = first.parentElement, i = 0; p && i < 6; p = p.parentElement, i++) {
      if (!group.every(c => p.contains(c))) continue;
      if ([...p.querySelectorAll(ANY_CONTROL)].some(c => !group.includes(c))) break;
      const own = [...p.querySelectorAll('label,legend,[class*="label" i],[class*="question" i]')]
        .find(l => !optionLabels.has(l) && !l.querySelector(ANY_CONTROL) && !group.some(c => c === l || c.contains(l) || l.contains(c)) && ![...optionLabels].some(o => o.contains(l)) && textOf(l));
      if (own) return textOf(own);
      const before = p.previousElementSibling;
      if (before && !before.matches(ANY_CONTROL) && !before.querySelector(ANY_CONTROL) && textOf(before)) return textOf(before);
    }
    return '';
  }

  function sensitive(question, options) {
    return excluded({ label: question }) || options.some(o => DEMOGRAPHIC.test(o) || excluded({ label: o }));
  }

  function choiceKey(question) {
    const key = classify({ label: question, type: 'radio' });
    return CHOICE_KEYS.includes(key) ? key : null;
  }

  /**
   * Describes a radio button, checkbox or switch and its group.
   * value: the picked option(s), or Yes/No for a lone checkbox, or '' when nothing is picked.
   */
  function choice(el) {
    const kind = kindOf(el) === 'radio' ? 'radio' : 'checkbox';
    const group = groupOf(el);
    const options = group.map(optionText);
    const lone = kind === 'checkbox' && group.length === 1;
    // "Yes" beside a box says nothing by itself; the question is then above it.
    const question = !lone ? questionFor(group) : /^(yes|no|i do|i am|i can|i will)\.?$/i.test(options[0]) ? questionFor(group) : options[0];
    if (!question || sensitive(question, options) || (kind === 'checkbox' && [question, ...options].some(t => CONSENT.test(t)))) return null;
    const picked = group.filter(checkedOf).map(optionText);
    const value = lone ? (checkedOf(el) ? 'Yes' : 'No') : picked.join('; ');
    return { kind, group, options, lone, question, value, key: choiceKey(question) };
  }

  const PLACEHOLDER = /^(select|choose|please|search|start typing|-+|—)|^$/i;

  /** The current pick of a custom drop-down or rich text box. */
  function customValue(el) {
    if (el.getAttribute('role') === 'listbox') {
      return [...el.querySelectorAll('[role="option"][aria-selected="true"]')].map(textOf).join('; ');
    }
    if (el.isContentEditable) return el.innerText.trim();
    // Libraries such as react-select show the pick beside an empty input.
    for (let p = el, i = 0; p && i < 4; p = p.parentElement, i++) {
      if (i && p.querySelectorAll(ANY_CONTROL).length > 1) break;
      const shown = [...p.querySelectorAll('[class*="single-value" i],[class*="singleValue" i],[class*="multi-value__label" i],[class*="multiValue" i] > :first-child')];
      if (shown.length) return shown.map(textOf).join('; ');
    }
    const value = (el.tagName === 'INPUT' ? el.value : textOf(el)).trim();
    return PLACEHOLDER.test(value) ? '' : value;
  }

  const CUSTOM = '[role="combobox"],button[aria-haspopup="listbox"],[role="listbox"],[contenteditable="true"],[contenteditable=""]';

  function customControls(root = document, out = []) {
    for (const el of root.querySelectorAll('*')) {
      // A listbox that belongs to a drop-down is read through the drop-down.
      const owned = el.getAttribute('role') === 'listbox' && el.id && root.querySelector(`[aria-controls~="${CSS.escape(el.id)}"],[aria-owns~="${CSS.escape(el.id)}"]`);
      if (!owned && !el.matches('select,textarea') && el.matches(CUSTOM)) out.push(el);
      else if (el.matches('[role="radio"],[role="checkbox"],[role="switch"]') && !el.matches('input')) out.push(el);
      if (el.shadowRoot) customControls(el.shadowRoot, out);
    }
    return out;
  }

  globalThis.PAControls = { choice, checkedOf, optionText, customValue, customControls, sensitive, CONSENT, clean };
})();
