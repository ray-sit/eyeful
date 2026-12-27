import { addressOf, gridTabs, isGrid, newSession, pendingKeyOf, savedSessions, sessionOf } from './sessions.js';

/**
 * Goes to the Eyeful tab that was used last. If none is open, reopens the last one or starts a new one.
 * `watch` goes to the new pane with its sound on; otherwise it is added quietly in the background.
 * Resolves to false if there was no room for another pane.
 */
async function openGrid(url, watch = false) {
  const pending = url && { url, watch };
  const sessions = await savedSessions();
  const rank = (tab) => (sessions.findIndex((s) => s.id === sessionOf(tab.url)) + 1) || Infinity;
  const [tab] = (await gridTabs()).sort((a, b) => rank(a) - rank(b));
  if (!tab) {
    const { settings } = await chrome.storage.local.get('settings');
    if (settings?.startup === 'new' || !sessions.length) {
      await newSession({ pending });
    } else {
      if (pending) await chrome.storage.session.set({ [pendingKeyOf(sessions[0].id)]: pending });
      await chrome.tabs.create({ url: addressOf(sessions[0].id) });
    }
    return true;
  }
  const loaded = tab.status === 'complete' && !tab.discarded;
  if (pending && !loaded) await chrome.storage.session.set({ [pendingKeyOf(sessionOf(tab.url))]: pending });
  if (!url || watch || !loaded) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
  return !url || !loaded || chrome.runtime.sendMessage({ type: 'add', tabId: tab.id, url, watch });
}

chrome.action.onClicked.addListener(() => openGrid());

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll(); // an update can leave the old entry behind
  chrome.contextMenus.create({
    id: 'add',
    title: 'Open link in Eyeful',
    contexts: ['link'],
    targetUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  chrome.contextMenus.create({
    id: 'page',
    title: 'Open this page in Eyeful',
    // Some players replace the page's menu, so it is on the tab and the icon too. Older browsers refuse 'tab'.
    contexts: ['page', 'video', 'action', ...(chrome.contextMenus.ContextType.TAB ? ['tab'] : [])],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  chrome.contextMenus.create({ id: 'new', title: 'New Eyeful tab', contexts: ['action'] });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'new') return newSession();
  if (info.menuItemId === 'add') return openGrid(info.linkUrl);
  const inGrid = isGrid(tab?.url); // there, the page is the pane that was clicked
  const url = inGrid ? info.frameUrl : tab?.url ?? info.pageUrl;
  if (!/^https?:/.test(url ?? '')) return openGrid();
  const added = await openGrid(url, true);
  if (added && tab && !inGrid) await chrome.tabs.update(tab.id, { muted: true }); // or you would hear it twice
});

// The header rule belongs to the grid page, so drop it as soon as its tab closes or goes elsewhere.
const dropRule = (tabId) => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tabId] });
chrome.tabs.onRemoved.addListener(dropRule);
chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0 && !isGrid(url)) dropRule(tabId);
});
