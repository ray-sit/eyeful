// Private windows. Eyeful runs there apart from the normal windows, but all of the browser's storage for extensions
// is shared between the two, even the kind that is only in memory. So nothing about a private tab may go there:
// its panes are in the tab's own sessionStorage, which is gone when the tab closes.

const isPrivate = chrome.extension.inIncognitoContext;

/** The panes of this tab from before a reload, or what the tab was opened with: { state, pending }. */
function readPrivate() {
  if (location.hash) return JSON.parse(decodeURIComponent(location.hash.slice(1)));
  return { state: JSON.parse(sessionStorage.getItem('panes')) };
}
const savePrivate = (state) => sessionStorage.setItem('panes', JSON.stringify(state));
/** The part of an address that hands these to a new tab. */
const handOver = (what) => `#${encodeURIComponent(JSON.stringify(what))}`;

/** Opens Eyeful in a private window, or a page that says how to allow that. */
async function openPrivate() {
  if (!await chrome.extension.isAllowedIncognitoAccess()) return void await chrome.tabs.create({ url: 'private.html' });
  await chrome.windows.create({ incognito: true, state: 'maximized', url: chrome.runtime.getURL(`grid.html?s=${crypto.randomUUID()}`) });
}

export { handOver, isPrivate, openPrivate, readPrivate, savePrivate };
