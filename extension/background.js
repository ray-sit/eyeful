const GRID = chrome.runtime.getURL('grid.html');

/** Focuses the grid tab, or opens it. There is only ever one, because it owns the saved state. */
async function openGrid(url) {
  const [existing] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [GRID] });
  if (!existing) {
    if (url) await chrome.storage.session.set({ pendingUrl: url });
    await chrome.tabs.create({ url: GRID });
    return;
  }
  if (url) chrome.runtime.sendMessage({ type: 'add', url });
  else {
    await chrome.tabs.update(existing.tabId, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  }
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
});
chrome.contextMenus.onClicked.addListener((info) => openGrid(info.linkUrl));

// The header rule belongs to the grid page, so drop it as soon as its tab closes or goes elsewhere.
const dropRule = (tabId) => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tabId] });
chrome.tabs.onRemoved.addListener(dropRule);
chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0 && !url.startsWith(GRID)) dropRule(tabId);
});
