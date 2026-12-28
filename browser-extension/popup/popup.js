import { parseSource, fetchProfile, listGenerated, findDocument, rawUrl } from '../lib/repo.js';
import { buildValues, listVariants, monthYear } from '../lib/profile.js';
import { CATEGORIES, DESTINATIONS, allowed, defaultSaveOptions, findNew, sortItem, mergeAnswers, applyAnswers } from '../lib/answers.js';
import { privateDocument } from '../lib/document.js';
import { readPrivate, savePrivate, proposePublic } from '../lib/github.js';

const $ = id => document.getElementById(id);
const YESNO = ['', 'Yes', 'No'];
const EXTRAS = [
  ['preferred_name', 'Preferred first name'], ['street', 'Street address'], ['city', 'City (overrides profile)'],
  ['state', 'State (overrides profile)'], ['postal_code', 'ZIP / postal code'], ['country', 'Country'],
  ['work_authorized', 'Legally authorized to work in the job’s country?', YESNO],
  ['needs_sponsorship', 'Need visa sponsorship now or in the future?', YESNO],
  ['relocate', 'Willing to relocate?', YESNO], ['salary', 'Salary expectation'],
  ['start_availability', 'Notice period / availability'], ['how_heard', 'How did you hear about us (default)']
];
let store, src, tab, found = [], captured = [];

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

/** Profile values with every saved answer laid on top. */
function currentValues(letter = '') {
  const variant = $('variant').value || 'GENERIC';
  const values = buildValues(store.profile, variant, {}, letter);
  applyAnswers(values, store.profile.application_answers?.answers, store.privateData?.answers, store.answers);
  for (const [k, v] of Object.entries(store.extras || {})) if (v) values.single[k] = v;
  return values;
}

async function init() {
  store = await chrome.storage.local.get(['source', 'privateSource', 'token', 'profile', 'files', 'extras', 'variant',
    'saveOptions', 'answers', 'applications', 'privateData']);
  store.saveOptions = { ...defaultSaveOptions(), ...store.saveOptions };
  renderSettings();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  showProfile();
}

function showProfile() {
  if (!store.profile) { $('who').textContent = 'Add your repository under Settings, then load your profile.'; return; }
  src = parseSource(store.source);
  $('who').textContent = `${store.profile.personal_info.full_name} · ${src.owner}/${src.repo}`;
  $('variant').replaceChildren(...listVariants(store.profile, store.files).map(v => new Option(v, v)));
  if ([...$('variant').options].some(o => o.value === store.variant)) $('variant').value = store.variant;
  $('variant').onchange = () => { store.variant = $('variant').value; chrome.storage.local.set({ variant: store.variant }); renderCopy(); };
  $('main').hidden = $('copyBox').hidden = false;
  renderCopy();
  findFrames();
}

function renderSettings() {
  for (const id of ['source', 'privateSource', 'token']) {
    $(id).value = store[id] || '';
    // Saved as you type, because a popup closes as soon as you click elsewhere.
    $(id).oninput = () => { store[id] = $(id).value.trim(); chrome.storage.local.set({ [id]: store[id] }); };
  }
  const head = el('tr', {}, el('th', { textContent: 'Data' }), ...DESTINATIONS.map(([, name]) => el('th', { textContent: name })));
  $('matrix').replaceChildren(head, ...CATEGORIES.map(([cat, name, hint]) => el('tr', {},
    el('td', { title: hint }, el('b', { textContent: name }), el('br'), el('span', { className: 'muted', textContent: hint })),
    ...DESTINATIONS.map(([dest, label]) => {
      const box = el('input', { type: 'checkbox', id: `${cat}-${dest}`, disabled: !allowed(cat, dest) });
      box.ariaLabel = `Save ${name} to ${label}`;
      box.checked = !box.disabled && !!store.saveOptions[cat]?.[dest];
      box.onchange = () => { store.saveOptions[cat][dest] = box.checked; chrome.storage.local.set({ saveOptions: store.saveOptions }); };
      return el('td', { className: 'center' }, box);
    }))));
  $('extras').replaceChildren(...EXTRAS.map(([key, text, options]) => {
    const input = el(options ? 'select' : 'input', { id: `x-${key}` });
    options?.forEach(o => input.add(new Option(o || '(leave blank)', o)));
    input.value = store.extras?.[key] || '';
    return el('label', { textContent: text }, input);
  }));
}

function renderCopy() {
  const v = currentValues();
  const rows = Object.entries(v.single).filter(([, x]) => x);
  v.experience.forEach((j, i) => {
    rows.push([`job ${i + 1}: ${j.job_company}`, `${j.job_title}\n${monthYear(j.job_start)} - ${monthYear(j.job_end)}\n${j.job_description}`]);
  });
  $('copy').replaceChildren(...rows.map(([k, x]) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = k.replaceAll('_', ' ');
    b.title = x;
    b.onclick = async () => { await navigator.clipboard.writeText(x); $('status').textContent = `Copied ${b.textContent}.`; };
    return b;
  }));
}

// Some career sites embed the form from another domain; that needs one extra permission.
async function findFrames() {
  const patterns = chrome.runtime.getManifest().optional_host_permissions;
  const suffixes = patterns.map(p => p.slice('https://*.'.length, -2));
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: () => [...document.querySelectorAll('iframe[src]')].map(f => f.src)
    });
    const wanted = [...new Set(result.map(u => {
      try { const h = new URL(u).hostname; return patterns[suffixes.findIndex(s => h === s || h.endsWith(`.${s}`))]; }
      catch { return undefined; }
    }).filter(Boolean))];
    if (!wanted.length || await chrome.permissions.contains({ origins: wanted })) return;
    $('frames').hidden = false;
    $('frames').onclick = async () => {
      if (await chrome.permissions.request({ origins: wanted })) $('frames').hidden = true;
    };
  } catch { /* browser pages cannot be scripted */ }
}

async function download(path, type) {
  const res = await fetch(rawUrl(src, path), { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not download ${path} (${res.status}).`);
  const blob = await res.blob();
  const base64 = await new Promise(done => {
    const r = new FileReader();
    r.onload = () => done(r.result.split(',')[1]);
    r.readAsDataURL(blob);
  });
  return { name: path.split('/').pop(), type, base64 };
}

async function inject() {
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content/matcher.js', 'content/fill.js', 'content/capture.js'] });
}

$('fill').onclick = async () => {
  $('fill').disabled = true;
  $('status').textContent = 'Filling…';
  try {
    const variant = $('variant').value;
    const files = store.files || [];
    const txt = findDocument(files, variant, 'cover', 'txt');
    const letter = txt ? await fetch(rawUrl(src, txt)).then(r => r.ok ? r.text() : '') : '';
    const values = currentValues(letter);
    const docs = {};
    if ($('attach').checked) {
      for (const kind of ['resume', 'cover']) {
        const path = findDocument(files, variant, kind, 'pdf');
        if (path) docs[kind] = await download(path, 'application/pdf');
      }
    }
    await inject();
    const frames = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: payload => globalThis.PAFill?.(payload),
      args: [{ values, files: docs }]
    });
    const filled = frames.flatMap(f => f.result?.filled || []);
    const skipped = frames.flatMap(f => f.result?.skipped || []);
    $('status').textContent = `Filled ${filled.length} field(s), outlined in amber. Review them before you submit.` +
      (skipped.length ? `\n\nFill these yourself:\n• ${[...new Set(skipped)].slice(0, 12).join('\n• ')}` : '');
  } catch (e) {
    $('status').textContent = `Could not fill this page: ${e.message}`;
  }
  $('fill').disabled = false;
};

$('undo').onclick = async () => {
  try {
    const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => globalThis.PAUndo?.() || 0 });
    $('status').textContent = `Cleared ${frames.reduce((n, f) => n + f.result, 0)} field(s).`;
  } catch (e) { $('status').textContent = e.message; }
};

$('load').onclick = async () => {
  const say = t => { $('loadStatus').textContent = t; };
  say('Loading…');
  try {
    const source = parseSource($('source').value);
    const profile = await fetchProfile(source);
    const files = await listGenerated(source);
    Object.assign(store, { source: $('source').value.trim(), profile, files, privateData: null });
    let extra = '';
    if (store.privateSource) {
      try {
        store.privateData = { answers: (await readPrivate(store.token, parseSource(store.privateSource))).data.answers };
        extra = ` Private repo: ${Object.keys(store.privateData.answers || {}).length} saved answer(s).`;
      } catch (e) { extra = ` Private repo not loaded. ${e.message}`; }
    }
    await chrome.storage.local.set({ source: store.source, profile, files, privateData: store.privateData });
    showProfile();
    say(`Loaded ${profile.personal_info.full_name}: ${profile.work_experience?.length || 0} jobs.${extra}`);
  } catch (e) { say(e.message); }
};

$('review').onclick = async () => {
  try {
    await inject();
    const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => globalThis.PACapture?.() || [] });
    const { pending = [] } = await chrome.storage.session.get('pending');
    const hosts = new Set([new URL(tab.url).hostname]);
    // Values from earlier steps first, so what is on screen now wins.
    captured = [...pending.filter(p => hosts.has(p.host)), ...frames.flatMap(f => f.result || [])];
    captured = [...new Map(captured.map(c => [sortItem(c).id, c])).values()];
    found = findNew(captured, currentValues(), { ...store.profile.application_answers?.answers, ...store.privateData?.answers, ...store.answers });
    renderFound();
  } catch (e) { $('status').textContent = `Could not read this page: ${e.message}`; }
};

function renderFound() {
  const logging = DESTINATIONS.some(([d]) => store.saveOptions.applications[d]);
  $('found').hidden = !found.length && !(logging && captured.length);
  $('status').textContent = found.length ? `${found.length} answer(s) not in your data. Untick anything you don’t want kept.`
    : captured.length ? 'Nothing new on this page.' : 'No typed answers found on this page.';
  $('items').replaceChildren(...found.map(item => {
    item.tick = el('input', { type: 'checkbox', checked: !item.oneOff });
    const kind = el('select', { ariaLabel: 'Data type' });
    CATEGORIES.slice(0, 3).forEach(([c, name]) => kind.add(new Option(name, c)));
    kind.value = item.category;
    kind.onchange = () => { item.category = kind.value; };
    return el('div', { className: 'item' },
      el('label', { className: 'row' }, item.tick, el('b', { textContent: item.question })),
      el('div', { className: 'value', textContent: item.value }), kind);
  }));
}

/** Sends each ticked answer, and the log, to the destinations chosen for its type. */
$('keep').onclick = async () => {
  $('keep').disabled = true;
  const picked = found.filter(i => i.tick.checked);
  const opts = store.saveOptions;
  const to = dest => picked.filter(i => allowed(i.category, dest) && opts[i.category][dest]);
  const application = { date: new Date().toISOString(), page: tab.url.split(/[?#]/)[0], title: tab.title,
    fields: captured.map(({ question, value }) => ({ question, value })) };
  const logTo = dest => dest !== 'publicRepo' && opts.applications[dest] && captured.length ? application : null;
  const done = [], failed = [];
  const attempt = async (name, fn) => { try { done.push(await fn()); } catch (e) { failed.push(`${name}: ${e.message}`); } };

  if (to('device').length || logTo('device')) await attempt('This device', async () => {
    const { merged } = mergeAnswers(store.answers, to('device'), { replace: true });
    store.answers = merged;
    if (logTo('device')) store.applications = [...(store.applications || []), application].slice(-500);
    await chrome.storage.local.set({ answers: merged, applications: store.applications || [] });
    return `This device: ${to('device').length} answer(s)${logTo('device') ? ' and the log' : ''}.`;
  });
  if (to('privateRepo').length || logTo('privateRepo')) await attempt('Private repo', async () => {
    if (!store.privateSource) throw new Error('No private repo is set.');
    const n = await savePrivate(store.token, parseSource(store.privateSource), to('privateRepo'), logTo('privateRepo'));
    store.privateData = { answers: mergeAnswers(store.privateData?.answers, to('privateRepo'), { replace: true }).merged };
    await chrome.storage.local.set({ privateData: store.privateData });
    return `Private repo: ${n} answer(s) added or updated${logTo('privateRepo') ? ', plus the log' : ''}.`;
  });
  if (to('publicRepo').length) await attempt('Public repo', async () => {
    const { added, url } = await proposePublic(store.token, src, to('publicRepo'));
    return added ? `Public repo: ${added} answer(s) in a pull request. ${url || ''}` : 'Public repo: already there.';
  });

  if (!failed.length) {
    await chrome.storage.session.remove('pending');
    $('found').hidden = true;
  }
  $('status').textContent = [...done, ...failed].join('\n') || 'Nothing was saved. Check the save options under Settings.';
  $('keep').disabled = false;
};

$('saveExtras').onclick = async () => {
  store.extras = Object.fromEntries(EXTRAS.map(([k]) => [k, $(`x-${k}`).value.trim()]));
  await chrome.storage.local.set({ extras: store.extras });
  $('extrasStatus').textContent = 'Saved on this device.';
  const items = EXTRAS.filter(([k]) => store.extras[k]).map(([key, question]) => sortItem({ key, question, value: store.extras[key] }))
    .filter(i => store.saveOptions[i.category].privateRepo);
  if (!items.length || !store.privateSource) return;
  try {
    await savePrivate(store.token, parseSource(store.privateSource), items);
    $('extrasStatus').textContent = 'Saved on this device and to your private repo.';
  } catch (e) { $('extrasStatus').textContent = `Saved on this device only. ${e.message}`; }
};

$('export').onclick = () => {
  const settings = EXTRAS.filter(([k]) => store.extras?.[k]).map(([key, question]) => sortItem({ key, question, value: store.extras[key] }));
  const data = { ...privateDocument(null, [...Object.entries(store.answers || {}).map(([id, a]) => ({ ...sortItem(a), id })), ...settings]),
    applications: store.applications || [] };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: 'private_profile.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$('wipe').onclick = async () => {
  if ($('wipe').dataset.sure !== 'yes') { $('wipe').dataset.sure = 'yes'; $('wipe').textContent = 'Click again to delete'; return; }
  await chrome.storage.local.remove(['answers', 'applications', 'extras', 'privateData']);
  await chrome.storage.session.remove('pending');
  location.reload();
};

init().catch(e => { $('who').textContent = e.message; });
