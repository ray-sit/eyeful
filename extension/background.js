import { gridTabs, isGrid, newSession, pendingKeyOf, savedSessions, sessionOf } from './sessions.js';
import { openSessions, restoreTabs, startAgain, trackTabs } from './open-tabs.js';
import { isPrivate, openPrivate } from './private.js';

/**
 * Goes to an Eyeful tab: the `target` session, 'new', or else the one used last. If none is open, reopens the
 * tabs from last time or starts a new one. `watch` goes to the new pane with its sound on; otherwise it is added
 * quietly in the background. Resolves to false if there was no room for another pane.
 */
async function openGrid(url, watch = false, target = null) {
  const pending = url && { url, watch };
  const sessions = await savedSessions();
  const rank = (tab) => (sessions.findIndex((s) => s.id === sessionOf(tab.url)) + 1) || Infinity;
  const tabs = (await gridTabs()).sort((a, b) => rank(a) - rank(b));
  const tab = tabs.find((t) => sessionOf(t.url) === target) ?? tabs[0];
  if (target === 'new' || !tab || (isPrivate && pending && (tab.status !== 'complete' || tab.discarded))) {
    await (target === 'new' || tab ? newSession({ pending }) : startAgain(pending));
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

// ---------- right-click menu ----------

const WEB = ['http://*/*', 'https://*/*'];
/** With an Eyeful tab open, each entry lets the user choose between the open ones and a new one. */
async function drawMenu() {
  const open = await openSessions();
  const choices = [...open, { id: 'new', name: 'New Eyeful tab' }];
  const drawn = JSON.stringify(choices);
  const key = isPrivate ? 'privateMenu' : 'menu'; // each has its own
  if ((await chrome.storage.session.get(key))[key] === drawn) return; // it may be on the screen, so leave it
  await chrome.contextMenus.removeAll();
  const add = (id, title, rest) => {
    chrome.contextMenus.create({ id, title, ...rest });
    if (!open.length) return;
    for (const choice of choices) {
      if (choice.id === 'new') chrome.contextMenus.create({ id: `${id}/line`, type: 'separator', parentId: id, ...rest });
      chrome.contextMenus.create({ id: `${id}/${choice.id}`, title: choice.name.replaceAll('&', '&&'), parentId: id, ...rest });
    }
  };
  add('add', 'Open link in Eyeful', { contexts: ['link'], targetUrlPatterns: WEB });
  add('page', 'Open this page in Eyeful', {
    // Some players replace the page's menu, so it is on the tab and the icon too. Older browsers refuse 'tab'.
    contexts: ['page', 'video', 'action', ...(chrome.contextMenus.ContextType.TAB ? ['tab'] : [])],
    documentUrlPatterns: WEB,
  });
  chrome.contextMenus.create({ id: 'new', title: 'New Eyeful tab', contexts: ['action'] });
  if (!isPrivate) chrome.contextMenus.create({ id: 'private', title: 'New private window', contexts: ['action'] });
  await chrome.storage.session.set({ [key]: drawn });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const [entry, target] = info.menuItemId.split('/');
  if (entry === 'new') return newSession();
  if (entry === 'private') return openPrivate();
  if (entry === 'add') return openGrid(info.linkUrl, false, target);
  const inGrid = isGrid(tab?.url); // there, the page is the pane that was clicked
  const url = inGrid ? info.frameUrl : tab?.url ?? info.pageUrl;
  if (!/^https?:/.test(url ?? '')) return openGrid(null, false, target);
  const added = await openGrid(url, true, target);
  if (added && tab && !inGrid) await chrome.tabs.update(tab.id, { muted: true }); // or you would hear it twice
});

// ---------- keeping track of the open tabs ----------

let work = Promise.resolve();
/** One at a time, because drawing the menu twice at once would create the same entries twice. */
const queue = (task) => { work = work.then(task).catch((err) => console.error(err)); };
let timer;
const changed = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    queue(trackTabs);
    queue(drawMenu);
  }, 300);
};

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'update') queue(restoreTabs); // also after a reload
  queue(() => chrome.storage.session.remove(['menu', 'privateMenu'])); // an update can leave the old menu behind
  queue(drawMenu);
});
chrome.runtime.onStartup.addListener(changed);
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (info.url || (info.status && isGrid(tab.url))) changed(); });
for (const event of ['onMoved', 'onAttached']) chrome.tabs[event].addListener(changed);
chrome.tabs.onRemoved.addListener((_id, { isWindowClosing }) => {
  if (!isWindowClosing) queue(trackTabs); // closing the browser should not forget its tabs
  queue(drawMenu);
});
chrome.storage.local.onChanged.addListener((changes) => {
  if (Object.keys(changes).some((key) => key === 'groups' || key.startsWith('session:'))) changed();
});

// The header rule belongs to the grid page, so drop it as soon as its tab closes or goes elsewhere.
const dropRule = (tabId) => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tabId] });
chrome.tabs.onRemoved.addListener(dropRule);
chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0 && !isGrid(url)) dropRule(tabId);
});
