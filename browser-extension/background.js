// Keep tokens and saved data unreadable to scripts running in web pages; only the
// short-lived, in-memory capture buffer is shared with them.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });
