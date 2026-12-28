// Every Eyeful tab is a session with its own panes. Its id is in the tab's address, so the browser
// brings the right one back when it restores, reopens or duplicates a tab.

import { handOver, isPrivate } from './private.js';

const GRID = chrome.runtime.getURL('grid.html');
const KEPT = 50; // closed sessions to remember

const keyOf = (id) => `session:${id}`;
const pendingKeyOf = (id) => `pending:${id}`;
const isGrid = (url) => url === GRID || Boolean(url?.startsWith(`${GRID}?`));
const sessionOf = (url) => new URL(url).searchParams.get('s');
const addressOf = (id) => `${GRID}?s=${id}`;

/** All saved sessions, the last used first. */
async function savedSessions() {
  if (isPrivate) { // those are not saved, so these are the open ones
    return (await gridTabs()).map((tab) => ({ id: sessionOf(tab.url), used: tab.lastAccessed ?? 0 })).sort((a, b) => b.used - a.used);
  }
  const all = await chrome.storage.local.get();
  return Object.entries(all)
    .filter(([key]) => key.startsWith('session:'))
    .map(([key, state]) => ({ id: key.slice('session:'.length), used: state.used ?? 0 }))
    .sort((a, b) => b.used - a.used);
}

/** Tabs that hold Eyeful, also those the browser has not loaded yet. */
const gridTabs = async () => (await chrome.tabs.query({ url: `${GRID}*` })).filter((tab) => isGrid(tab.url));

/** Opens a new session in a tab, optionally with saved panes or with a page to add. */
async function newSession({ state, pending } = {}) {
  const id = crypto.randomUUID();
  if (isPrivate) return void await chrome.tabs.create({ url: addressOf(id) + handOver({ state, pending }) });
  if (state) await chrome.storage.local.set({ [keyOf(id)]: { ...state, used: Date.now() } });
  if (pending) await chrome.storage.session.set({ [pendingKeyOf(id)]: pending });
  await chrome.tabs.create({ url: addressOf(id) });
  const open = new Set((await gridTabs()).map((tab) => sessionOf(tab.url)));
  const old = (await savedSessions()).slice(KEPT).filter((session) => !open.has(session.id));
  await chrome.storage.local.remove(old.map((session) => keyOf(session.id)));
}

export { addressOf, gridTabs, isGrid, keyOf, newSession, pendingKeyOf, savedSessions, sessionOf };
