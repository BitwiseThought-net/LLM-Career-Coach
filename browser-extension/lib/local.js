// A profile file on this computer. Chrome does not give extensions file paths: you pick
// (or create) the file in a file dialog and Chrome hands over a handle, kept in IndexedDB.
const DB = 'profile-autofill', STORE = 'handles', KEY = 'profile';

function db(mode, run) {
  return new Promise((done, fail) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); done(request.result); };
      tx.onerror = () => fail(tx.error);
    };
  });
}

export const saveHandle = handle => db('readwrite', s => s.put(handle, KEY));
export const getHandle = () => db('readonly', s => s.get(KEY));

/** Must be called straight from a click: Chrome may ask you to allow access again. */
export async function allowAccess(handle) {
  const options = { mode: 'readwrite' };
  if (await handle.queryPermission(options) === 'granted') return;
  if (await handle.requestPermission(options).catch(() => '') !== 'granted')
    throw new Error(`Chrome has not allowed access to ${handle.name}. Open Settings in a tab and press Load profile.`);
}

/** The file's text, or null if it has been moved or deleted. */
export async function readText(handle) {
  try { return await (await handle.getFile()).text(); }
  catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
}

export async function writeText(handle, text) {
  try {
    const out = await handle.createWritable();
    await out.write(text);
    await out.close();
  } catch (e) {
    if (e.name !== 'NotFoundError') throw e;
    throw new Error(`${handle.name} is gone and could not be recreated. Press Create new file in Settings.`);
  }
}
