// Nothing the extension stores is readable by scripts running in web pages.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// Settings of the removed private-repository feature.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.remove(['privateSource', 'privateData', 'saveOptions']));

// Answers typed on earlier steps of a form, held in memory only. Content scripts send them here.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== 'remember' || sender.id !== chrome.runtime.id || !sender.tab) return;
  const entry = { ...message.entry, host: new URL(sender.url).hostname };
  queue = queue.then(async () => {
    const { pending = [], vaultKey } = await chrome.storage.session.get(['pending', 'vaultKey']);
    const { vault } = await chrome.storage.local.get('vault');
    if (!vaultKey && !vault?.plain) return; // locked or not set up
    const rest = pending.filter(p => !(p.host === entry.host && p.question === entry.question));
    if (!entry.remove) rest.push(entry);
    await chrome.storage.session.set({ pending: rest.slice(-300) });
  }).catch(() => {});
});
