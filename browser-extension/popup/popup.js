import { parseSource, fetchProfile, listGenerated, findDocument, rawUrl } from '../lib/repo.js';
import { buildValues, listVariants, monthYear } from '../lib/profile.js';
import { findNew, sortItem, mergeAnswers, applyAnswers } from '../lib/answers.js';
import { profileAdditions } from '../lib/document.js';
import { ALGORITHMS, encrypt } from '../lib/crypto.js';
import { proposeUpdate, createProfile } from '../lib/github.js';
import { DEFAULT_NAME } from '../lib/profilefile.js';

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
// The same page is the toolbar popup and, opened in a tab, the settings page.
let inTab = false;

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

/** Profile values with every saved answer laid on top. */
function currentValues(letter = '') {
  const variant = $('variant').value || 'GENERIC';
  const values = buildValues(store.profile, variant, {}, letter);
  applyAnswers(values, store.profile.application_answers?.answers, store.answers);
  for (const [k, v] of Object.entries(store.extras || {})) if (v) values.single[k] = v;
  return values;
}

async function init() {
  store = await chrome.storage.local.get(['loaded', 'source', 'profilePath', 'algorithm', 'key', 'encrypt', 'includePrivate', 'updatePr', 'token', 'remember',
    'download', 'profile', 'profileFile', 'files', 'extras', 'variant', 'answers']);
  store.remember ??= true;
  store.encrypt ??= true;
  if (!store.loaded && store.profile) store.loaded = { source: store.source, path: store.profileFile || 'profile.json' };
  inTab = !!await chrome.tabs.getCurrent();
  if (inTab) { document.body.className = 'page'; $('actions').hidden = true; }
  renderSettings();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  showProfile();
}

function showProfile() {
  if (!store.profile || !store.loaded?.source) { $('who').textContent = 'Enter your repo below, then load your profile.'; $('settings').open = true; return; }
  const { loaded } = store;
  src = { ...parseSource(loaded.source), path: loaded.path };
  $('who').textContent = `${store.profile.personal_info.full_name || '(name not filled in)'} · ${src.owner}/${src.repo}/${src.path}`;
  $('variant').replaceChildren(...listVariants(store.profile, store.files).map(v => new Option(v, v)));
  if ([...$('variant').options].some(o => o.value === store.variant)) $('variant').value = store.variant;
  $('variant').onchange = () => { store.variant = $('variant').value; chrome.storage.local.set({ variant: store.variant }); renderCopy(); };
  $('main').hidden = $('copyBox').hidden = false;
  renderCopy();
  if (!inTab) findFrames();
}

function showMode() {
  $('cryptoBox').hidden = !store.encrypt;
  $('plainNote').hidden = store.encrypt;
  $('plainNote').textContent = store.loaded?.encrypted
    ? 'Your repo file is encrypted now. The next pull request publishes it as plain text, which anyone can read and which stays in the repo’s history.'
    : 'The repo file is written as plain text, which anyone can read.';
  // Until you choose, private answers go only into encrypted files.
  const including = store.includePrivate ?? !!(store.encrypt && store.key);
  $('includePrivate').checked = including;
  $('privateNote').textContent = including && !(store.encrypt && store.key)
    ? 'Without encryption, anyone can read these in your public repo, and they stay in its history.' : '';
}

function renderSettings() {
  // Saved as you type, because a popup closes as soon as you click elsewhere.
  const keep = (id, value) => { store[id] = value; chrome.storage.local.set({ [id]: value }); };
  showMode();
  for (const id of ['source', 'profilePath', 'key', 'token']) {
    $(id).value = store[id] || '';
    $(id).oninput = () => { keep(id, $(id).value.trim()); showMode(); };
  }
  $('algorithm').replaceChildren(...ALGORITHMS.map(a => new Option(a, a)));
  $('algorithm').value = store.algorithm || ALGORITHMS[0];
  $('download').value = store.download || 'none';
  for (const id of ['algorithm', 'download']) $(id).onchange = () => keep(id, $(id).value);
  for (const id of ['encrypt', 'updatePr', 'includePrivate', 'remember']) {
    $(id).checked = !!store[id];
    $(id).onchange = () => { keep(id, $(id).checked); showMode(); };
  }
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
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content/matcher.js', 'content/fill.js', 'content/controls.js', 'content/capture.js'] });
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

/** How the profile file is to be written. */
const writeOptions = () => ({ key: store.key, algorithm: $('algorithm').value, encrypt: store.encrypt });

const say = t => { $('loadStatus').textContent = t; };

/** Stores a freshly read profile and shows it. */
async function adopt(loaded, { profile, algorithm }, files) {
  loaded.encrypted = !!algorithm;
  Object.assign(store, { loaded, profile, files });
  if (algorithm) store.algorithm = $('algorithm').value = algorithm;
  await chrome.storage.local.set({ loaded, profile, files, ...(algorithm && { algorithm }) });
  showProfile();
  showMode();
}

const summary = (profile, path, algorithm) => `Loaded ${profile.personal_info.full_name || 'an unnamed profile'}: ` +
  `${profile.work_experience?.length || 0} jobs from ${path}${algorithm ? ` (encrypted, ${algorithm})` : ''}.`;

async function loadProfile() {
  const source = parseSource($('source').value);
  let result, note = '';
  try {
    result = await fetchProfile(source, { path: store.profilePath, key: store.key });
  } catch (e) {
    if (!e.missing) throw e;
    const path = e.path || DEFAULT_NAME;
    result = { ...await createProfile(store.token, source, path, writeOptions()), path };
    note = result.created ? `\n${path} did not exist. Merge this pull request to create it: ${result.url}`
      : result.pending ? `\n${path} is waiting in this pull request: ${result.url}` : '';
  }
  await adopt({ source: $('source').value.trim(), path: result.path }, result, await listGenerated(source));
  say(summary(result.profile, result.path, result.algorithm) + note);
}

async function load() {
  say('Loading…');
  $('load').disabled = true;
  try { await loadProfile(); } catch (e) { say(e.message); }
  $('load').disabled = false;
}
$('load').onclick = load;

// What was read from a page is dropped as soon as that page is left.
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id !== tab?.id || !(change.status === 'loading' || change.url) || !captured.length) return;
  captured = []; found = [];
  $('items').replaceChildren();
  $('found').hidden = true;
  $('status').textContent = '';
});

$('review').onclick = async () => {
  try {
    await inject();
    const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => globalThis.PACapture?.() || [] });
    captured = frames.flatMap(f => f.result || []);
    captured = [...new Map(captured.map(c => [sortItem(c).id, c])).values()];
    found = findNew(captured, currentValues(), { ...store.profile.application_answers?.answers, ...store.answers });
    renderFound();
  } catch (e) { $('status').textContent = `Could not read this page: ${e.message}`; }
};

function renderFound() {
  const wanted = ['application', 'both'].includes(store.download);
  $('found').hidden = !found.length && !(wanted && captured.length);
  $('status').textContent = found.length ? `${found.length} answer(s) not in your data. Untick anything you don’t want kept.`
    : captured.length ? 'Nothing new on this page.' : 'No typed answers found on this page.';
  $('items').replaceChildren(...found.map(item => {
    item.tick = el('input', { type: 'checkbox', checked: !item.oneOff });
    return el('div', { className: 'item' },
      el('label', { className: 'row' }, item.tick, el('b', { textContent: item.question })),
      el('div', { className: 'value', textContent: item.value }));
  }));
}

/** Saves a JSON file to the Downloads folder, encrypted when a key is set. */
async function downloadJson(name, data) {
  let text = JSON.stringify(data, null, 2) + '\n';
  const key = store.encrypt ? store.key : '';
  if (key) text = await encrypt(text, key, $('algorithm').value);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const filename = `${name}.${key ? 'crypt' : 'json'}`;
  el('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return filename;
}

$('keep').onclick = async () => {
  $('keep').disabled = true;
  const picked = found.filter(i => i.tick.checked);
  const done = [], failed = [];
  const attempt = async (name, fn) => { try { done.push(await fn()); } catch (e) { failed.push(`${name}: ${e.message}`); } };
  const mode = store.download || 'none';

  if (store.remember && picked.length) await attempt('This device', async () => {
    store.answers = mergeAnswers(store.answers, picked, { replace: true }).merged;
    await chrome.storage.local.set({ answers: store.answers });
    return `Remembered ${picked.length} answer(s) on this device.`;
  });
  if (['application', 'both'].includes(mode) && captured.length) await attempt('Application data', async () => {
    const name = await downloadJson('application_data', { date: new Date().toISOString(), page: tab.url.split(/[?#]/)[0],
      title: tab.title, fields: captured.map(({ question, value }) => ({ question, value })) });
    return `Downloaded ${name}.`;
  });
  if (['profile', 'both'].includes(mode) && picked.length) await attempt('Profile data', async () =>
    `Downloaded ${await downloadJson('profile_additions', profileAdditions(picked))}.`);
  if (store.updatePr && picked.length) await attempt('Pull request', async () => {
    const { added, withheld, url } = await proposeUpdate(store.token, src, picked, { ...writeOptions(), includePrivate: store.includePrivate });
    const held = withheld ? ` ${withheld} private answer(s) left out. To include them, tick “Include private answers” under Settings.` : '';
    return (added ? `Pull request with ${added} answer(s): ${url || ''}` : 'Pull request: nothing to add.') + held;
  });

  if (!failed.length) $('found').hidden = true;
  $('status').textContent = [...done, ...failed].join('\n') || 'Nothing to do. Check the options under Settings.';
  $('keep').disabled = false;
};

$('saveExtras').onclick = async () => {
  store.extras = Object.fromEntries(EXTRAS.map(([k]) => [k, $(`x-${k}`).value.trim()]));
  await chrome.storage.local.set({ extras: store.extras });
  $('extrasStatus').textContent = 'Saved on this device.';
};

$('wipe').onclick = async () => {
  if ($('wipe').dataset.sure !== 'yes') { $('wipe').dataset.sure = 'yes'; $('wipe').textContent = 'Click again to delete'; return; }
  await chrome.storage.local.remove(['answers', 'extras', 'applications']);
  location.reload();
};

// Nothing is read or collected until you have agreed.
async function gate() {
  const { consent } = await chrome.storage.local.get('consent');
  $('consent').hidden = !!consent;
  $('app').hidden = !consent;
  if (consent) await init();
}

const gateSay = e => { $('gateStatus').textContent = e.message; };

$('agree').onclick = async () => { await chrome.storage.local.set({ consent: 1 }); await gate().catch(gateSay); };

gate().catch(gateSay);
