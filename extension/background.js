const GRID = chrome.runtime.getURL('grid.html');

/**
 * Focuses the grid tab, or opens it. There is only ever one, because it owns the saved state.
 * `watch` goes to the new pane with its sound on; otherwise it is added quietly in the background.
 * Resolves to false if there was no room for another pane.
 */
async function openGrid(url, watch = false) {
  const [existing] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [GRID] });
  if (!existing) {
    if (url) await chrome.storage.session.set({ pending: { url, watch } });
    await chrome.tabs.create({ url: GRID });
    return true;
  }
  if (!url || watch) {
    await chrome.tabs.update(existing.tabId, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  }
  return !url || chrome.runtime.sendMessage({ type: 'add', url, watch });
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
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'add') return openGrid(info.linkUrl);
  const inGrid = tab?.url === GRID; // there, the page is the pane that was clicked
  const url = inGrid ? info.frameUrl : tab?.url ?? info.pageUrl;
  if (!/^https?:/.test(url ?? '')) return openGrid();
  const added = await openGrid(url, true);
  if (added && tab && !inGrid) await chrome.tabs.update(tab.id, { muted: true }); // or you would hear it twice
});

// The header rule belongs to the grid page, so drop it as soon as its tab closes or goes elsewhere.
const dropRule = (tabId) => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tabId] });
chrome.tabs.onRemoved.addListener(dropRule);
chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0 && !url.startsWith(GRID)) dropRule(tabId);
});
