// Remembers which Eyeful tabs are open and where, because reloading or updating the extension closes them all.
import { addressOf, gridTabs, keyOf, newSession, pendingKeyOf, savedSessions, sessionOf } from './sessions.js';
import { isPrivate } from './private.js';

/** Notes the open tabs. `last` keeps the ones from before the last tab was closed. */
async function trackTabs() {
  if (isPrivate) return;
  const now = (await gridTabs())
    .map(({ url, windowId, index, active }) => ({ id: sessionOf(url), windowId, index, active }))
    .filter(({ id }) => id);
  await chrome.storage.local.set({ openTabs: { now, ...(now.length ? { last: now } : await lastTabs()) } });
}
const lastTabs = async () => {
  const { openTabs } = await chrome.storage.local.get('openTabs');
  return { last: openTabs?.last ?? [] };
};

/** Opens these tabs again where they were, or in the current window if theirs is gone. */
async function openAgain(tabs, activeId) {
  const windows = new Set((await chrome.windows.getAll()).map(({ id }) => id));
  const saved = new Set((await savedSessions()).map(({ id }) => id));
  const open = new Set((await gridTabs()).map((tab) => sessionOf(tab.url)));
  const missing = tabs.filter(({ id }) => saved.has(id) && !open.has(id)).sort((a, b) => a.index - b.index);
  for (const { id, windowId, index, active } of missing) {
    const place = windows.has(windowId) ? { windowId, index } : {};
    const tab = { url: addressOf(id), active: activeId ? id === activeId : active };
    // Fewer tabs than before can make the old index too high.
    await chrome.tabs.create({ ...tab, ...place }).catch(() => chrome.tabs.create(tab));
  }
}

/** After an update or a reload: brings back the tabs that it closed, in the windows that are still there. */
async function restoreTabs() {
  if (isPrivate) return; // the browser forgets those
  const { openTabs } = await chrome.storage.local.get('openTabs');
  const windows = new Set((await chrome.windows.getAll()).map(({ id }) => id));
  await openAgain((openTabs?.now ?? []).filter(({ windowId }) => windows.has(windowId)));
}

/** Without any Eyeful tab open: starts fresh or reopens the tabs from last time, as the settings say. */
async function startAgain(pending) {
  const { settings } = await chrome.storage.local.get('settings');
  const [recent] = await savedSessions();
  if (isPrivate || settings?.startup === 'new' || !recent) return newSession({ pending });
  if (pending) await chrome.storage.session.set({ [pendingKeyOf(recent.id)]: pending });
  const { last } = await lastTabs();
  await openAgain(last.some(({ id }) => id === recent.id) ? last : [...last, { id: recent.id, index: Infinity }], recent.id);
}

/** The open Eyeful tabs with a name for each, the last used first. */
async function openSessions() {
  if (isPrivate) return (await savedSessions()).map(({ id }, i) => ({ id, name: `Private tab ${i + 1}` })); // no sites in the menu
  const [sessions, tabs, { groups = [] }] = [await savedSessions(), await gridTabs(), await chrome.storage.local.get('groups')];
  const open = new Set(tabs.map((tab) => sessionOf(tab.url)));
  const ids = sessions.map(({ id }) => id).filter((id) => open.has(id));
  const states = await chrome.storage.local.get(ids.map(keyOf));
  return ids.map((id) => ({ id, name: nameOf(states[keyOf(id)], groups) }));
}

/** For example "Work: github.com, wikipedia.org… (4 panes)". */
function nameOf({ group, mode, panes = [] }, groups) {
  const name = groups.some((g) => g.name === group) ? group : mode === 'work' ? 'Work' : 'Media';
  const hosts = panes.map(({ url }) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : ''));
  const sites = [...new Set(hosts.filter(Boolean))];
  if (!sites.length) return name;
  return `${name}: ${sites.slice(0, 2).join(', ')}${sites.length > 2 ? '…' : ''} (${panes.length} ${panes.length === 1 ? 'pane' : 'panes'})`;
}

export { nameOf, openSessions, restoreTabs, startAgain, trackTabs };
