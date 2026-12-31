// Nothing the extension stores is readable by scripts running in web pages.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// Left over from removed features.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.remove(['privateSource', 'privateData', 'saveOptions', 'vault']));
