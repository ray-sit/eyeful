import { MAX_PICTURES, PANEL_SIDES, PEEK_LABEL, arrange, floatAt, moveDivider, peekTiles, placeOf, readSizes, readTools, readZoom, stepZoom } from './layout.js';
import { isWebUrl, toUrl } from './address.js';
import { paneShim } from './pane-shim.js';
import { SIGN_IN_HOSTS, popupAction } from './popups.js';
import { changeGroups, readGroups } from './groups.js';
import { wireGroups } from './groups-form.js';
import { wireDividers } from './dividers.js';
import { wirePanel } from './panel.js';
import { countPanes, dropAt, fitTree, insertPane, movePane, neighbour, readTree, removePane, resizeTree, roomiest, treeOf } from './tree.js';
import { wireDrag } from './drag.js';
import { wireLayoutMenu } from './layout-menu.js';
import { drawBadge } from './badge.js';
import { drawPeek } from './peek.js';
import { drawMore } from './more-button.js';
import { createSuggestions } from './suggest-list.js';
import { wireTools } from './tools.js';
import { DEFAULT_SETTINGS, loadSettingsForm, wireSettings } from './settings-form.js';
import { wireTabs } from './tabs.js';
import { cookieShim, readableCookies, writeCookie } from './cookies.js';
import { addressOf, gridTabs, keyOf, newSession, pendingKeyOf, sessionOf } from './sessions.js';
import { isPrivate, readPrivate, savePrivate } from './private.js';

const MAX_PANES = 16;
const TOPBAR_HEIGHT = 40;
const HEADER_HEIGHT = 34;
const GAP = 3;
const WIDE_GAP = 6; // easier to grab, when panes can be resized
const GRAB = 8; // in full screen, where there is no gap: the part of the panes that resizes them
const PAGER = 28; // the page buttons of the Focus panel
const LAYOUTS = ['auto', 'columns', 'rows', 'focus', 'custom'];
// Granted to any site (*): a pane often moves on from the address it was opened with, and the
// default would cover only that first site.
const PANE_FEATURES = [
  'autoplay', 'clipboard-write', 'encrypted-media', 'fullscreen', 'picture-in-picture', 'screen-wake-lock',
];
const byId = (id) => document.getElementById(id);
const topbar = document.querySelector('.topbar');
const fullscreen = matchMedia('(display-mode: fullscreen)'); // true for the button and for F11

let panes = []; // { frame, header, input, url, muted, blocked, history, index }; the order gives the numbers
let active = null; // the pane being used
let previousLayout = 'auto'; // what Enlarge goes back to
let large = null; // the big pane in the focus layout
let onlyActive = false; // the Single view: just the active pane
let viewMuted = false; // the user muted the Single or Focus view
let syncScroll = false; // only in the Work mode
let hasPeeked = false; // the same for the other panes at the side of the Single view
let peeking = false; // they show
let peeked = []; // which ones
let altHeld = false; // Alt on its own shows them too
let hasArranged = false; // the user has moved a pane in the Custom layout, so needs no hint
let tools = readTools(); // where the floating tools are, and whether they are shrunk
let mode = 'media'; // or 'work': panes can be resized, sound does not follow, and hidden pages keep running
let layout = 'auto';
let sizes = {}; // what the user resized, by divider key
let tree = null; // the boxes of the Custom layout, from tree.js
let side = 'right'; // where the focus layout puts the other panes
let panel = null; // which page of those panes shows, if they do not all fit
let panelStart = 0; // the first of them on that page
let offPage = new Set(); // the panes on its other pages
let settings = DEFAULT_SETTINGS;
let sessionId = sessionOf(location.href);
let used = Date.now(); // when this tab was last in front, to know which one to go back to
let group = null; // the name of the group that is open
let groups = []; // { name, layout, large, panes }
let beforeGroup = null; // the panes that opening a group replaced
let lastClosed = null; // the pane that was closed last
let undoUntil = 0; // when the Undo button goes away; the Groups window still offers it for groups

// ---------- browser plumbing ----------

/** Lets sites load inside this tab's panes. Scoped to this tab; other tabs keep their protection. */
async function allowFraming(tabId) {
  // In this order, so a tab that opens in between is not mistaken for a closed one.
  const hasPrivate = await chrome.extension.isAllowedIncognitoAccess();
  const rules = await chrome.declarativeNetRequest.getSessionRules();
  const open = new Set((await gridTabs()).map((tab) => tab.id));
  await chrome.declarativeNetRequest.updateSessionRules({
    // Normal and private windows share the rules, but cannot see each other's tabs.
    removeRuleIds: rules.map((rule) => rule.id).filter((id) => id === tabId || (!hasPrivate && !open.has(id))),
    addRules: [{
      id: tabId,
      condition: { tabIds: [tabId], resourceTypes: ['sub_frame'] },
      action: {
        type: 'modifyHeaders',
        responseHeaders: ['x-frame-options', 'content-security-policy'].map((header) => ({ header, operation: 'remove' })),
      },
    }],
  });
}

function injectShim(tabId) {
  chrome.webNavigation.onCommitted.addListener(({ tabId: tab, frameId, url }) => {
    // Players also live in about:srcdoc, about:blank and blob: frames.
    if (tab !== tabId || frameId === 0 || !/^(https?|about|blob):/.test(url)) return;
    chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      world: 'MAIN',
      injectImmediately: true,
      func: paneShim,
      args: [SIGN_IN_HOSTS],
    }).catch(() => {}); // the frame can be gone already
  });
}

/** The optional permissions the user has given. The browser's own objects stay after one is taken back. */
let allowed = [];
let canCapture = false;
const checkAllowed = async () => {
  const { permissions, origins } = await chrome.permissions.getAll();
  allowed = permissions;
  canCapture = origins.includes('<all_urls>');
};
chrome.permissions.onAdded.addListener(checkAllowed);
chrome.permissions.onRemoved.addListener(checkAllowed);

/**
 * Shows the page in a pane, but nothing embedded in it, the login cookies it would see in its own tab. It names the
 * document and not the frame: by the time the cookies are read, the frame can show another site.
 */
async function giveCookies(documentId, cookies) {
  await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] }, world: 'MAIN', injectImmediately: true, func: cookieShim, args: [await cookies],
  }).catch(() => {}); // the page can be gone already
}

function shareCookies() {
  const early = new Map(); // frame id -> { origin, cookies }, read before the page starts so its first script can see them
  const isPane = (e) => e.tabId === tabId && e.parentFrameId === 0 && isWebUrl(e.url);
  chrome.webNavigation.onBeforeNavigate.addListener((e) => {
    if (allowed.includes('cookies') && isPane(e)) early.set(e.frameId, { origin: new URL(e.url).origin, cookies: readableCookies(e.url) });
  });
  chrome.webNavigation.onCommitted.addListener(async (e) => {
    if (!allowed.includes('cookies') || !isPane(e)) return;
    const { origin, cookies } = early.get(e.frameId) ?? {};
    early.delete(e.frameId);
    if (origin === new URL(e.url).origin) await giveCookies(e.documentId, cookies);
    await giveCookies(e.documentId, readableCookies(e.url)); // the page's own reply may have changed them
  });
}

/** Closes tabs that a page managed to open past the blocker in pane-shim.js. */
let contextMenuAt = 0;
function blockNewTabs(tabId) {
  chrome.webNavigation.onCreatedNavigationTarget.addListener(({ sourceTabId, tabId: opened, url }) => {
    if (sourceTabId !== tabId || popupAction(url, 'foreground-tab') === 'window') return;
    if (Date.now() - contextMenuAt < 15000) return; // chosen from Brave's right-click menu
    chrome.tabs.remove(opened).catch(() => {});
    if (active) block(active, url);
  });
}

/** What reopening the panes needs. */
const snapshot = () => ({
  mode,
  layout,
  sizes,
  ...(tree && { tree }),
  side,
  large: Math.max(0, panes.indexOf(large)),
  panes: panes.map(({ url, muted, zoom, synced, playAlong }) => ({
    url, muted, ...(zoom !== 1 && { zoom }), ...(!synced && { synced }), ...(playAlong && { playAlong }),
  })),
});

function save() {
  const state = { ...snapshot(), syncScroll, group, used };
  return isPrivate ? savePrivate(state) : chrome.storage.local.set({ [keyOf(sessionId)]: state });
}
/** The settings and groups belong to all Eyeful tabs. */
const saveShared = async () => { if (!isPrivate) await chrome.storage.local.set({ settings, groups, tools, hasArranged, hasPeeked }); };

// ---------- panes ----------

/** Every address a pane opens passes through here. The fixed start means it can only be a website. */
function load(pane, url) {
  if (!isWebUrl(url)) return;
  const { href, protocol } = new URL(url);
  const scheme = protocol === 'http:' ? 'http://' : 'https://';
  pane.url = url;
  pane.frame.src = scheme + href.slice(scheme.length);
}

function navigate(pane, url) {
  visit(pane, url);
  load(pane, url);
  render();
}

/** Each pane keeps its own history: the browser's is shared by every frame in the tab. */
function visit(pane, url) {
  if (pane.history[pane.index] === url) return;
  pane.history.splice(pane.index + 1, Infinity, url);
  pane.index = pane.history.length - 1;
}

function step(pane, by) {
  const url = pane.history[pane.index + by];
  if (!url) return;
  pane.index += by;
  load(pane, url);
  render();
}

/** Where new panes open. */
const homepage = () => (mode === 'work' ? settings.workHomepage : settings.homepage);

/** A new pane starts muted if you already hear another one. */
const startsMuted = () => mode === 'work' || panes.some((p) => !p.muted);

function addPane(url = homepage(), muted = startsMuted(), activate = true) {
  if (panes.length >= MAX_PANES) return null;
  const frame = document.createElement('iframe');
  frame.allow = PANE_FEATURES.map((feature) => `${feature} *`).join('; ');
  const header = byId('header').content.firstElementChild.cloneNode(true);
  const edge = document.createElement('div');
  edge.className = 'pane-edge';
  const pane = { frame, header, edge, input: header.querySelector('input'), url, title: '', muted, playAlong: false, zoom: 1, synced: true, blocked: null, history: [], index: -1 };
  for (const button of header.querySelectorAll('[data-run]')) {
    button.onclick = () => commands[button.dataset.run](pane);
  }
  wireAddress(pane);
  edge.onmouseleave = cancelEdge;
  edge.onmousemove = () => restAtEdge(() => revealHeader(pane)); // not mouseenter: Chrome misses the mouse leaving for a page
  header.onmouseleave = leaveBars;
  wireMove(pane);
  makeRoom(pane);
  if (activate || !active) active = pane;
  large ??= pane;
  navigate(pane, url);
  document.body.append(header, frame, edge);
  return pane;
}

function reopen({ url, muted, zoom, synced, playAlong }) {
  const pane = addPane(url, Boolean(muted), false);
  if (pane) Object.assign(pane, { zoom: readZoom(zoom), synced: synced !== false, playAlong: playAlong === true });
  return pane;
}

/** For the Add button. In the Work mode you can type an address right away. */
function addNew() {
  const pane = addPane();
  if (pane && mode === 'work') editAddress(pane);
}

function editAddress(pane) {
  revealHeader(pane); // it may be hidden; while you type it stays
  pane.input.focus();
  revealHeader(null);
}

/** Adds a pane to the list. In the Custom layout it takes half of the largest one. */
function makeRoom(pane) {
  let index = panes.length;
  if (layout === 'custom' && index && tree && countPanes(tree) === index) { // else saved panes are being opened
    const { index: at, place } = roomiest(tree, innerWidth, innerHeight);
    ({ tree, index } = insertPane(tree, at, place));
  }
  panes.splice(index, 0, pane);
}

function setLayout(value) {
  if (value === 'custom' && !tree && panes.length) { // start from what is on the screen
    const now = treeOf(currentCells());
    tree = now.tree;
    panes = now.order.map((i) => panes[i]);
  }
  if (value === 'focus' && !soundPane()) viewMuted = false;
  if (value === 'focus' && (onlyActive || layout !== 'focus')) large = active ?? large;
  if (layout !== 'focus') previousLayout = layout;
  layout = value;
  onlyActive = false;
  render();
}

function setMode(value) {
  if (value === mode) return;
  // Only the Media mode has sound that follows a pane, so keep what can be heard now.
  const muted = panes.map(isMuted);
  panes.forEach((pane, i) => { pane.muted = muted[i]; });
  const wasHome = panes.length === 1 && panes[0].url === homepage();
  viewMuted = false;
  mode = value;
  if (wasHome) navigate(panes[0], homepage()); // nothing opened yet, so start on this mode's homepage
  else render();
}

/** Goes to a pane; it also becomes the large one, or the only one, if that is the current view. */
function select(pane) {
  active = pane;
  large = pane;
  peeking = altHeld; // then you can go on choosing
  render();
  showBadge(pane);
  pane.frame.focus();
}

function selectNext(step, from = active) {
  if (panes.length) select(panes[(panes.indexOf(from) + step + panes.length) % panes.length]);
}

/**
 * Alt and an arrow bring the next pane into view in the Single and Focus views. Left and Right only do so if the other
 * panes are in a row; otherwise they go back and forward on the page.
 */
function stepOf(code) {
  if (panes.length < 2 || !(onlyActive || layout === 'focus')) return 0;
  const isRow = side === 'top' || side === 'bottom';
  return { ArrowUp: -1, ArrowDown: 1, ...(isRow && { ArrowLeft: -1, ArrowRight: 1 }) }[code] ?? 0;
}

function block(pane, url) {
  pane.blocked = { count: (pane.blocked?.count ?? 0) + 1, url: isWebUrl(url) ? url : null };
  render();
}

/**
 * In the Single and Focus views sound follows this pane, and panes the user turned on play along with it.
 * Each pane's own setting waits for the other views.
 */
function soundPane() {
  if (mode === 'work') return null;
  if (onlyActive) return active;
  return layout === 'focus' ? large : null;
}
const isMuted = (pane) => {
  if (!soundPane()) return pane.muted;
  return pane === soundPane() ? viewMuted : !pane.playAlong;
};
const isAlone = (pane) => panes.length > 1 && !pane.muted && panes.every((p) => p === pane || p.muted);
let soundBefore = null; // pane -> muted, from before one pane was singled out

const commands = {
  openBlocked: (pane) => addPane(pane.blocked.url, true),
  back: (pane) => step(pane, -1),
  forward: (pane) => step(pane, 1),
  reload: (pane) => load(pane, pane.url),
  home: (pane) => navigate(pane, homepage()),
  mute(pane) {
    if (pane === soundPane()) {
      viewMuted = !viewMuted;
      if (viewMuted) pane.playAlong = false; // or it would be back once you watch another one
    } else if (soundPane()) pane.playAlong = !pane.playAlong;
    else pane.muted = !pane.muted;
    render();
  },
  /** Hear only this pane, or bring back the sound from before if it already is the only one. */
  solo(pane) {
    if (soundPane()) {
      viewMuted = false;
      for (const p of panes) p.playAlong = false;
      return select(pane);
    }
    if (isAlone(pane)) {
      // With nothing to go back to, such as after a restart, turn everything on.
      for (const p of panes) p.muted = soundBefore ? soundBefore.get(p) ?? p.muted : false;
      soundBefore = null;
    } else {
      if (!soundBefore || !panes.some(isAlone)) soundBefore = new Map(panes.map((p) => [p, p.muted]));
      for (const p of panes) p.muted = p !== pane;
    }
    render();
  },
  sync(pane) {
    pane.synced = !pane.synced;
    render();
  },
  enlarge(pane) {
    if (!onlyActive && layout === 'focus' && large === pane) {
      setLayout(previousLayout);
    } else {
      setLayout('focus');
      select(pane);
    }
  },
  close(pane) {
    const index = panes.indexOf(pane);
    const { url, muted, zoom, synced, playAlong } = pane;
    lastClosed = { tree, url, muted, zoom, synced, playAlong, index, large: large === pane, sound: new Map(panes.map((p) => [p, p.muted])), before: soundBefore, wasMuted: soundBefore?.get(pane) };
    undoUntil = Date.now() + 15000;
    setTimeout(render, 15100);
    panes = panes.filter((p) => p !== pane);
    if (layout === 'custom') tree = removePane(tree, index);
    if (active === pane) active = panes[Math.min(index, panes.length - 1)] ?? null;
    if (large === pane) large = panes[0] ?? null;
    if (!panes.length) onlyActive = false;
    const hadFocus = document.activeElement === pane.frame;
    pane.frame.remove();
    pane.header.remove();
    pane.edge.remove();
    if (!muted) keepSound();
    if (barHides()) flashTopbar(4000); // the Undo button is in it
    render();
    if (hadFocus) active?.frame.focus();
  },
};

/** The last pane you heard has closed: go back to the sound from before it was singled out, or hear another one. */
function keepSound() {
  const isSilent = () => panes.every((p) => p.muted);
  if (isSilent() && soundBefore) {
    for (const p of panes) p.muted = soundBefore.get(p) ?? p.muted;
    soundBefore = null;
  }
  if (isSilent() && active && mode === 'media') active.muted = false;
}

/** Brings back the pane that was closed last, or the panes that a group replaced. */
function undo() {
  undoUntil = 0;
  if (!lastClosed) return runGroups('undo');
  const { tree: oldTree, index, large: wasLarge, sound, before, wasMuted, ...saved } = lastClosed;
  lastClosed = null;
  if (layout === 'custom') tree = oldTree; // with room for it
  const pane = reopen(saved);
  if (!pane) return;
  panes.splice(panes.indexOf(pane), 1);
  panes.splice(index, 0, pane);
  for (const [p, muted] of sound) p.muted = muted;
  soundBefore = before && new Map([...before, [pane, wasMuted]]);
  active = pane;
  if (wasLarge) large = pane;
  render();
}

const suggestions = createSuggestions(() => allowed.includes('history'), (url) => go(active, url)); // a setting

function go(pane, url) {
  pane.input.blur();
  if (url) navigate(pane, url);
}

function wireAddress(pane) {
  const { input } = pane;
  // The page title is shown until you go to edit the address.
  input.onfocus = () => {
    input.value = pane.url;
    input.select();
    active = pane; // shortcuts act on the pane whose address you are in
    render();
    suggestions.open(input);
  };
  input.oninput = (e) => suggestions.type(e);
  input.onblur = () => {
    suggestions.close();
    input.value = pane.title || pane.url;
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      go(pane, suggestions.chosen() ?? toUrl(input.value));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!e.altKey && suggestions.step(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
    } else if (e.key === 'Escape') {
      input.blur();
    }
  };
}

// ---------- groups ----------

/** Swaps all the panes for a saved set. */
function openPanes(set) {
  for (const pane of panes) {
    pane.frame.remove();
    pane.header.remove();
    pane.edge.remove();
  }
  panes = [];
  active = null;
  large = null;
  onlyActive = false;
  viewMuted = false;
  soundBefore = null;
  lastClosed = null;
  group = set.name ?? null;
  mode = set.mode;
  sizes = set.sizes;
  tree = set.tree ?? null;
  side = set.side;
  panelStart = 0;
  layout = LAYOUTS.includes(set.layout) ? set.layout : 'auto';
  if (layout !== 'focus') previousLayout = layout;
  set.panes.forEach(reopen);
  if (panes.length) select(panes[set.large] ?? panes[0]);
  else render();
}

/** Does what the Groups window asks for, and returns what it should show. */
function runGroups(action, name, value) {
  let error;
  if (action === 'open') {
    const found = groups.find((g) => g.name === name);
    if (found) {
      beforeGroup = panes.length ? { ...snapshot(), name: group } : null;
      undoUntil = Date.now() + 15000;
      if (barHides()) flashTopbar(4000); // the Undo button is in it
      setTimeout(render, 15100);
      openPanes(found);
    } else {
      error = 'That group no longer exists.';
    }
  } else if (action === 'openNew') {
    const { name: opened, ...state } = groups.find((g) => g.name === name);
    newSession({ state: { ...state, group: opened } });
  } else if (action === 'undo') {
    if (beforeGroup) openPanes(beforeGroup);
    beforeGroup = null;
    render();
  } else if (action !== 'list') {
    const result = changeGroups(groups, action, name, action === 'rename' ? value : snapshot());
    error = result.error;
    if (!error) {
      const index = groups.findIndex((g) => g.name === name);
      groups = result.groups;
      if (action === 'save') group = groups.at(-1).name;
      if (action === 'rename' && group === name) group = groups[index].name;
      saveShared();
      render();
    }
  }
  return { groups, canUndo: beforeGroup !== null, error };
}

const refreshGroups = wireGroups(byId('groupsForm'), runGroups, () => byId('groupsDialog').close(), 'Eyeful tab');
byId('groups').onclick = () => {
  refreshGroups();
  byId('groupsDialog').showModal();
};
byId('undo').onclick = undo;

// ---------- drawing ----------

const isInView = (pane) => !onlyActive || pane === active;
const isShown = (pane) => isInView(pane) && !offPage.has(pane);

let watching = false;
let holdUntil = 0;

/**
 * A video's built-in button takes the monitor for a moment before pane-shim.js undoes it.
 * That is not the user switching watch mode, so keep the current mode until it has passed.
 */
function updateWatching() {
  if (document.fullscreenElement?.localName === 'iframe') {
    holdUntil = Infinity;
  } else if (holdUntil === Infinity) {
    holdUntil = Date.now() + 1000;
    setTimeout(render, 1050);
  }
  if (Date.now() >= holdUntil) watching = fullscreen.matches;
}
document.addEventListener('fullscreenchange', render);

/**
 * Full screen for the whole window, like F11. With the page's own requestFullscreen, Brave leaves
 * a video that uses the built-in controls stuck over the other panes.
 */
let windowState = 'normal'; // what to go back to
async function setWatching(on) {
  const { id, state } = await chrome.windows.getCurrent();
  if (on && state !== 'fullscreen') windowState = state;
  if (on !== (state === 'fullscreen')) await chrome.windows.update(id, { state: on ? 'fullscreen' : windowState });
}

/** Whether the top bar only shows with the mouse at the top edge. Without panes there is nothing else to use. */
const barHides = () => watching || (settings.hideTopbar && panes.length > 0);
/** Whether a pane's address bar only shows with the mouse at the top of the pane. */
const headersHide = () => watching || settings.hideHeaders;

const canResize = () => mode === 'work' || settings.resizeInMedia || (layout === 'custom' && !onlyActive);

/** Moves a divider, or without a position puts its panes back to their usual size. */
const drawDividers = wireDividers((divider, position) => {
  if (divider.key.startsWith('custom')) {
    tree = resizeTree(tree, divider.key, position === undefined ? null : moveDivider(divider, position));
    return render();
  }
  sizes = { ...sizes };
  if (position === undefined) delete sizes[divider.key];
  else sizes[divider.key] = moveDivider(divider, position);
  render();
});

// ---------- moving panes ----------

/** The place of every pane. Those on another page of the Focus panel have none, so then as in the Auto layout. */
function currentCells() {
  if (!onlyActive && !offPage.size && panes.every((p) => p.cell)) return panes.map((p) => p.cell);
  return arrange('auto', panes.length, { x: 0, y: 0, width: innerWidth, height: innerHeight }, { headerHeight: HEADER_HEIGHT }).cells;
}

function move(from, to, place) {
  const [pane, other] = [panes[from], panes[to]];
  const moved = movePane({ layout, tree, count: panes.length, from, to, place });
  tree = moved.tree;
  panes = moved.order.map((i) => panes[i]);
  if (layout === 'focus' && [pane, other].includes(large)) large = large === pane ? other : pane;
  active = pane;
  render();
}

const dropMark = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'drop-mark', hidden: true }));
function wireMove(pane) {
  let target = null;
  const end = () => { dropMark.hidden = true; };
  wireDrag(pane.header.querySelector('.number'), {
    move(x, y) {
      const from = panes.indexOf(pane);
      target = onlyActive ? null : dropAt(layout, panes.map((p) => (isShown(p) ? p.cell : null)), x, y);
      if (target?.index === from) target = null;
      dropMark.hidden = !target;
      if (!target) return;
      for (const [css, value] of Object.entries({ left: target.box.x, top: target.box.y, width: target.box.width, height: target.box.height })) {
        dropMark.style[css] = `${value}px`;
      }
    },
    drop() {
      end();
      if (!target) return;
      if (layout === 'custom' && !hasArranged) {
        hasArranged = true;
        saveShared();
      }
      move(panes.indexOf(pane), target.index, target.place);
    },
    cancel: end,
    click: () => select(pane),
  });
}

function moveToSide(side) {
  if (onlyActive || !active) return;
  const from = panes.indexOf(active);
  const to = neighbour(panes.map((p) => (isShown(p) ? p.cell : null)), from, side);
  if (to >= 0) move(from, to, 'middle');
}

function turnPanel(step) {
  if (!panel) return;
  panelStart = Math.max(0, Math.min(panel.pages - 1, panel.page + step)) * panel.per;
  render();
}
const drawPanel = wirePanel(turnPanel);

const toolsArea = () => {
  const y = barHides() ? 0 : TOPBAR_HEIGHT;
  return { x: 0, y, width: innerWidth, height: innerHeight - y };
};
const toolsSize = () => ({ width: workTools.panel.offsetWidth, height: workTools.panel.offsetHeight });
const workTools = wireTools({
  sync() {
    syncScroll = !syncScroll;
    render();
  },
  zoom(step) {
    active.zoom = stepZoom(active.zoom, step);
    render();
  },
  small(on) {
    const at = floatAt(tools, toolsSize(), toolsArea());
    tools = { ...tools, small: on };
    placeTools();
    tools = { ...tools, ...placeOf(at, toolsSize(), toolsArea()) }; // so the same button is still under the mouse
    placeTools();
    saveShared();
  },
  move(x, y) {
    tools = { ...tools, ...placeOf({ x, y }, toolsSize(), toolsArea()) };
    saveShared();
    placeTools();
  },
  resized: placeTools,
  waiting: () => (canCapture ? undefined : 'Your browser asks for a permission first.'),
  capture,
  deliver,
});
function placeTools() {
  const state = {
    shown: mode === 'work' && panes.length > 0,
    small: tools.small,
    sync: syncScroll,
    zoom: active?.zoom ?? 1,
    number: panes.indexOf(active) + 1,
  };
  workTools.draw(state); // first, because its size decides its place
  const at = floatAt(tools, toolsSize(), toolsArea());
  workTools.draw({ ...state, at });
  Object.assign(workTools.panel.style, { left: `${at.x}px`, top: `${at.y}px` });
}

/** A picture of this tab, and the part of it with the active pane or all panes. */
async function capture(which) {
  // First, because the browser only shows its question in direct response to a click.
  if (!await chrome.permissions.request({ origins: ['<all_urls>'] })) {
    throw new Error('Your browser did not give Eyeful that permission.');
  }
  flashUntil = 0;
  hideTopbar();
  document.body.classList.add('capturing');
  try {
    await new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve, 100)); }); // until that is on the screen
    const boxes = (which === 'all' ? panes.filter(isShown) : [active])
      .flatMap(({ frame, header }) => (which === 'all' && !headersHide() ? [frame, header] : [frame]))
      .map((el) => el.getBoundingClientRect());
    const [x, y] = [Math.min(...boxes.map((box) => box.left)), Math.min(...boxes.map((box) => box.top))];
    const crop = { x, y, width: Math.max(...boxes.map((box) => box.right)) - x, height: Math.max(...boxes.map((box) => box.bottom)) - y };
    const picture = await fetch(await chrome.tabs.captureVisibleTab({ format: 'png' }));
    return { images: [{ x: 0, y: 0, width: innerWidth, height: innerHeight, data: await picture.blob() }], crop };
  } finally {
    document.body.classList.remove('capturing');
  }
}

async function deliver(action, blob, name) {
  if (action === 'copy') {
    window.focus(); // a page in a pane may have it, and then copying is refused
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

/** Buttons lose their text if the user prefers that, or in steps as far as it does not fit. */
function drawLabels() {
  const steps = ['fewer-labels', 'no-layout-labels', 'icons-only'];
  document.body.classList.remove(...steps);
  if (settings.iconsOnly) document.body.classList.add('icons-only');
  const isCrowded = () => [topbar, byId('chips')].some((el) => el.scrollWidth > el.clientWidth);
  while (steps.length && isCrowded()) document.body.classList.add(steps.shift());
}

/** Without panes, offers a new one or a saved group. */
function drawEmpty() {
  const empty = byId('empty');
  empty.hidden = panes.length > 0;
  empty.querySelector('.or').hidden = groups.length === 0;
  empty.querySelector('.empty-groups').replaceChildren(...groups.map(({ name }) => {
    const button = document.createElement('button');
    button.className = 'neutral';
    button.textContent = name;
    button.onclick = () => runGroups('open', name);
    return button;
  }));
}

function render() {
  updateWatching();
  document.body.classList.toggle('watching', watching);
  document.documentElement.classList.toggle('work', mode === 'work');
  document.body.classList.toggle('bar-hides', barHides());
  document.body.classList.toggle('headers-hide', headersHide());
  const top = barHides() ? 0 : TOPBAR_HEIGHT;
  const headerHeight = headersHide() ? 0 : HEADER_HEIGHT;
  const area = { x: 0, y: top, width: innerWidth, height: Math.max(0, innerHeight - top) };
  const inView = panes.filter(isInView);
  if (layout === 'custom' && panes.length) tree = fitTree(tree, panes.length);
  // The large pane takes the first cell; the others keep their order. Only this list is sorted:
  // moving an iframe in the document would reload it.
  if (layout === 'focus' && inView.includes(large)) inView.sort((a, b) => (b === large) - (a === large));
  const gap = canResize() ? WIDE_GAP : GAP;
  const arranged = arrange(layout, inView.length, area, {
    gap: watching ? 0 : gap, grab: GRAB, headerHeight, sizes: canResize() ? sizes : {}, side,
    start: panelStart, perPage: settings.perPage, pager: PAGER, overlay: watching, stretch: settings.stretchLast, tree,
  });
  panel = arranged.panel;
  offPage = new Set(inView.filter((_, i) => !arranged.cells[i]));
  const cells = arranged.cells.filter(Boolean);
  const shown = inView.filter((pane) => !offPage.has(pane));
  if (offPage.has(active)) { // shortcuts should not act on a pane you cannot see
    if (document.activeElement === active.frame) large.frame.focus();
    active = large;
  }
  drawPanel(panel);
  drawDividers(canResize() ? arranged.dividers : []);

  peeking &&= canPeek() && area.width > 0 && area.height > headerHeight;
  peeked = peeking && panes.length <= MAX_PICTURES ? panes.filter((pane) => pane !== active) : [];
  panes.forEach((pane, i) => {
    pane.header.hidden = !isShown(pane);
    pane.edge.hidden = true;
    pane.frame.style.visibility = isShown(pane) || peeked.includes(pane) ? '' : 'hidden';
    pane.frame.classList.toggle('peeked', peeked.includes(pane));
    drawHeader(pane, i);
    tell(pane.frame.contentWindow, pane);
  });
  shown.forEach((pane, i) => {
    const { x, y, width, height } = pane.cell = cells[i];
    const px = (box) => Object.fromEntries(Object.entries(box).map(([k, v]) => [k, `${v}px`]));
    // A header that hides lies over the page, and below the top bar where both appear.
    Object.assign(pane.header.style, px({ left: x, top: headersHide() && y === 0 ? TOPBAR_HEIGHT : y, width }));
    pane.header.classList.toggle('first', y === 0 && !headersHide()); // moves down while the top bar shows
    Object.assign(pane.edge.style, px({ left: x, top: y, width }));
    pane.edge.hidden = !headersHide() || y <= 0; // the top bar's own edge covers the first row
    // A smaller page gets a larger frame, which is then shrunk to fit. Only the Work mode has the buttons for it.
    const zoom = mode === 'work' ? pane.zoom : 1;
    const box = { left: x, top: y + headerHeight, width: width / zoom, height: Math.max(0, height - headerHeight) / zoom };
    pane.page = { x, y: box.top, width, height: Math.max(0, height - headerHeight) };
    Object.assign(pane.frame.style, px(box), { transform: zoom === 1 ? '' : `scale(${zoom})` });
  });
  placePeek();
  drawChips();
  placeTools();

  for (const button of topbar.querySelectorAll('.group [data-layout]')) {
    const on = !onlyActive && button.dataset.layout === layout;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  drawMore(byId('more'), onlyActive ? null : layout);
  const hint = hintNow();
  if (byId('hint').textContent !== hint) byId('hint').textContent = hint;
  byId('undo').hidden = !(lastClosed || beforeGroup) || Date.now() >= undoUntil;
  byId('undo').title = lastClosed ? 'Open the closed pane again' : 'Go back to the panes from before';
  byId('add').disabled = panes.length >= MAX_PANES;
  byId('muteAll').disabled = panes.length === 0;
  const muteAll = panes.some((p) => !isMuted(p)) ? 'Mute all' : 'Unmute all';
  byId('muteAll').querySelector('.label').textContent = muteAll;
  byId('muteAll').querySelector('.icon').textContent = muteAll === 'Mute all' ? '\uE74F' : '\uE767';
  byId('muteAll').title = muteAll;
  byId('watch').querySelector('.label').textContent = watching ? 'Exit full screen' : 'Full screen';
  byId('watch').title = watching ? 'Exit full screen (F11 or Esc)' : 'Fill the screen with the panes (F11)';
  drawEmpty();
  // The browser shows this on the tab, so several can be told apart.
  const name = groups.some((g) => g.name === group) ? group : { media: 'Media', work: 'Work' }[mode];
  document.title = `Eyeful: ${name}`;
  drawLabels(); // last, when everything has its final width
  save();
}

function drawHeader(pane, i) {
  const button = (name) => pane.header.querySelector(`[data-run=${name}]`);
  pane.header.classList.toggle('active', pane === active);
  pane.header.querySelector('.number').textContent = i + 1;
  const { blocked } = pane;
  button('openBlocked').hidden = !blocked;
  if (blocked) {
    button('openBlocked').textContent = `${blocked.count} blocked`;
    button('openBlocked').disabled = !blocked.url;
    button('openBlocked').title = blocked.url
      ? `Pop-up blocked. Click to open it in a new pane: ${blocked.url}`
      : 'Pop-up blocked';
  }
  if (document.activeElement !== pane.input) pane.input.value = pane.title || pane.url; // don't clobber typing
  pane.input.title = pane.url;
  button('back').disabled = pane.index <= 0;
  button('forward').disabled = pane.index >= pane.history.length - 1;
  const muted = isMuted(pane);
  button('mute').textContent = muted ? '\uE74F' : '\uE767';
  button('mute').title = `${!muted ? 'Mute' : soundPane() && pane !== soundPane() ? 'Hear this pane too' : 'Unmute'} (Alt+M)`;
  button('mute').setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  button('mute').classList.toggle('audible', !muted);
  const alone = isAlone(pane);
  button('solo').title = `${!alone ? 'Hear only this pane' : soundBefore ? 'Bring back the other sound' : 'Hear all panes'}${i < 9 ? ` (Alt+Shift+${i + 1})` : ''}`;
  const enlarged = !onlyActive && layout === 'focus' && pane === large;
  button('enlarge').title = enlarged ? 'Back to the previous layout' : 'Make this pane large';
  button('sync').hidden = !isSyncing();
  button('sync').title = pane.synced ? 'This pane scrolls with the others. Click to leave it out.' : 'Scroll this pane with the others';
  for (const [name, on] of [['solo', alone], ['enlarge', enlarged], ['sync', pane.synced]]) {
    button(name).classList.toggle('on', on);
    button(name).setAttribute('aria-pressed', on);
  }
  button('solo').classList.toggle('audible', alone);
  button('solo').hidden = Boolean(soundPane()) || mode === 'work'; // sound goes with the pane being watched
}

/** One chip per pane: its number goes to it, and shows whether you can hear it. */
function drawChips() {
  const chips = byId('chips');
  while (chips.children.length > panes.length) chips.lastChild.remove();
  while (chips.children.length < panes.length) {
    chips.append(Object.assign(document.createElement('button'), { className: 'chip' }));
  }
  panes.forEach((pane, i) => {
    const chip = chips.children[i];
    const audible = !isMuted(pane);
    chip.onclick = () => select(pane);
    chip.oncontextmenu = (e) => {
      e.preventDefault();
      commands.mute(pane);
    };
    chip.textContent = i + 1;
    chip.title = `Go to pane ${i + 1}${i < 9 ? ` (Alt+${i + 1})` : ''}: ${pane.title || pane.url}\nRight-click to ${audible ? 'mute it' : 'hear it'}`;
    chip.setAttribute('aria-label', `Pane ${i + 1}: ${pane.title || pane.url}${audible ? ', sound on' : ''}`);
    if (pane === active && !chip.classList.contains('on')) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    chip.classList.toggle('on', pane === active);
    chip.classList.toggle('audible', audible);
    chip.setAttribute('aria-pressed', pane === active);
  });
  topbar.querySelector('.panes').hidden = panes.length === 0;
  for (const id of ['previous', 'next']) {
    byId(id).hidden = !onlyActive;
    byId(id).disabled = panes.length < 2;
  }
  byId('single').disabled = panes.length === 0;
  byId('panel').hidden = !(layout === 'focus' && !onlyActive && panes.length > 1);
  byId('panel').dataset.side = side;
  byId('panel').querySelector('.label').textContent = 'Move small panes';
  byId('panel').title = `The small panes are ${{ right: 'on the right', left: 'on the left', top: 'at the top', bottom: 'at the bottom' }[side]}. Click to move them.`;
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.classList.toggle('on', button.dataset.mode === mode);
    button.setAttribute('aria-pressed', button.dataset.mode === mode);
  }
  byId('single').classList.toggle('on', onlyActive);
  byId('single').setAttribute('aria-pressed', onlyActive);
}

// ---------- talking to the pages ----------

/** Whether panes scroll together, or whether this one takes part. */
const isSyncing = (pane) => syncScroll && mode === 'work' && pane?.synced !== false;

/** Sends a pane's settings to a frame and everything nested in it. */
function tell(target, pane) {
  if (!target) return;
  const paused = settings.pauseHidden && mode === 'media' && !isShown(pane) && !peeked.includes(pane) && isMuted(pane);
  target.postMessage({ eyeful: true, muted: isMuted(pane), paused, watching, barHides: barHides() || headersHide(), syncScroll: isSyncing(pane), altPeeks: canPeek(), altSteps: stepOf('ArrowDown') !== 0 }, '*');
  for (let i = 0; i < target.length; i++) tell(target[i], pane);
}

function paneOf(source) {
  let frame = source;
  while (frame && frame.parent !== window && frame.parent !== frame) frame = frame.parent;
  return panes.find((p) => p.frame.contentWindow === frame);
}

window.addEventListener('message', (e) => {
  if (!e.data?.eyeful || !e.source) return;
  const pane = paneOf(e.source);
  if (!pane) return;
  const { type, url } = e.data;
  if (type === 'key') return void shortcut(e.data.code, e.data.shift);
  if (type === 'alt') return void followAlt(e.data.is);
  if (type === 'contextmenu') return void (contextMenuAt = Date.now());
  if (type === 'blocked') return block(pane, url);
  if (type === 'open' && isWebUrl(url)) return addPane(url, true, false), render();
  if (type === 'navigate' && isWebUrl(url)) return navigate(pane, url);
  if (type === 'focus') {
    if (pane === active || !isShown(pane)) return;
    active = pane;
    return render();
  }
  if (type === 'pointer') return hideTopbar();
  if (type === 'leave') return void setWatching(false);
  if (type === 'title') {
    if (e.source !== pane.frame.contentWindow || pane.title === String(e.data.title)) return;
    pane.title = String(e.data.title);
    return render();
  }
  if (type === 'scrolled') {
    const scrollTo = Number(e.data.position);
    if (!isSyncing(pane) || !isShown(pane) || !(scrollTo >= 0 && scrollTo <= 1)) return;
    for (const p of panes) if (p !== pane && isShown(p) && isSyncing(p)) p.frame.contentWindow.postMessage({ eyeful: true, scrollTo }, '*');
    return;
  }
  if (type === 'cookie') {
    // Only for the site in the pane itself, and only for that site's own cookies.
    if (allowed.includes('cookies') && e.source === pane.frame.contentWindow && isWebUrl(e.origin)) {
      const page = new URL(pane.url).origin === e.origin ? pane.url : e.origin;
      writeCookie(String(e.data.text), page);
    }
    return;
  }
  if (type !== 'location') return;
  tell(e.source, pane);
  // A page may only report an address on its own site.
  if (e.source !== pane.frame.contentWindow || !isWebUrl(url) || new URL(url).origin !== e.origin) return;
  if (e.data.loaded) {
    pane.blocked = null;
    pane.title = '';
    render();
  }
  if (url === pane.url) return;
  pane.url = url;
  visit(pane, url);
  render();
});

// ---------- settings ----------

let fillSettings = null;
byId('openSettings').onclick = async () => {
  const dialog = byId('settingsDialog');
  if (!fillSettings) {
    const form = await loadSettingsForm();
    if (dialog.contains(byId('settings'))) return; // clicked twice
    dialog.append(form);
    byId('cancel').onclick = () => dialog.close();
    fillSettings = wireSettings(form, (chosen) => {
      applySettings(chosen);
      saveShared();
      dialog.close();
    });
  }
  await fillSettings(settings);
  if (!dialog.open) dialog.showModal();
};
wireTabs(byId('helpDialog'));
byId('help').onclick = () => byId('helpDialog').showModal();

function applySettings(chosen) {
  const wasHiding = settings.hideTopbar;
  settings = chosen;
  if (settings.hideTopbar && !wasHiding) flashTopbar(2000); // show where the bar went
  render();
}

// ---------- startup ----------

/** Every shortcut ends up here, whether it was pressed in the grid or reported by a pane. */
function shortcut(code, shift) {
  if (code === 'F9') return setOnlyActive(!onlyActive);
  if (code === 'F1') return byId('helpDialog').showModal();
  if (code === 'F5' || code === 'KeyR') return active && commands.reload(active);
  if (shift && code.startsWith('Arrow')) return moveToSide({ Left: 'left', Right: 'right', Up: 'top', Down: 'bottom' }[code.slice(5)]);
  if (stepOf(code)) return selectNext(stepOf(code), onlyActive ? active : large);
  const onPage = { KeyM: 'mute', KeyW: 'close', ArrowLeft: 'back', ArrowRight: 'forward', Home: 'home' }[code];
  if (onPage) return active && commands[onPage](active);
  if (code === 'KeyN') return addNew();
  if (code === 'KeyL') return active && editAddress(active);
  if (code === 'Comma') return selectNext(-1);
  if (code === 'Period') return selectNext(1);
  if (code === 'PageUp') return turnPanel(-1);
  if (code === 'PageDown') return turnPanel(1);
  const pane = panes[Number(code.at(-1)) - 1];
  if (pane) (shift ? commands.solo : select)(pane);
}

/** What the top bar says about something you cannot see, until you have done it once. */
function hintNow() {
  if (panes.length < 2) return '';
  if (onlyActive) return hasPeeked ? '' : `Hold Alt, or move the mouse to the ${peekSide()} edge, to see all panes`;
  return layout === 'custom' && !hasArranged ? 'Drag a pane’s number to an edge of another pane' : '';
}

/** Says which pane you switched to where nothing else does: with only one in view, or without address bars. */
function showBadge(pane) {
  if (!pane.page || !(onlyActive || headersHide())) return;
  const badge = byId('badge');
  const { x, y, width } = pane.page;
  Object.assign(badge.style, { right: `${innerWidth - x - width + 12}px`, top: `${y + 12}px`, maxWidth: `${Math.min(360, width - 24)}px` });
  badge.hidden = false;
  const fading = drawBadge(badge, { number: panes.indexOf(pane) + 1, title: pane.title || pane.url });
  fading.onfinish = () => { badge.hidden = true; };
}

// ---------- the other panes at the side of the Single view ----------

/** Like the Focus panel, but not at the top, where the bars are, or at the right, where pages have their scroll bar. */
const peekSide = () => (side === 'top' || side === 'bottom' ? 'bottom' : 'left');
const canPeek = () => onlyActive && panes.length > 1;

/** Puts small pictures of the other panes over the page. They are the pages themselves, shrunk. */
function placePeek() {
  const [strip, back, edge] = [byId('peek'), byId('peekBack'), byId('peekEdge')];
  if (!canPeek()) stopPeekTimer();
  byId('peekShield').hidden = !peeking && !peekTimer;
  edge.hidden = !canPeek() || peeking;
  edge.dataset.side = peekSide();
  strip.hidden = back.hidden = !peeking;
  if (!peeking) return;
  const { page } = active;
  const { box, tiles, hasPictures } = peekTiles(panes.length, page, peekSide());
  for (const el of [strip, back]) Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
  peeked.forEach((pane) => {
    const tile = tiles[panes.indexOf(pane)];
    const zoom = mode === 'work' ? pane.zoom : 1;
    Object.assign(pane.frame.style, {
      left: `${tile.x}px`, top: `${tile.y + PEEK_LABEL}px`, width: `${page.width / zoom}px`, height: `${page.height / zoom}px`,
      transform: `scale(${(tile.width / page.width) * zoom})`,
    });
  });
  const cards = panes.map((pane, i) => ({
    id: pane, number: i + 1, title: pane.title || pane.url, isAudible: !isMuted(pane), isCurrent: pane === active, hasPicture: hasPictures, ...tiles[i], x: tiles[i].x - box.x, y: tiles[i].y - box.y,
  }));
  drawPeek(strip, cards, select);
}
function setPeeking(on) {
  peeking = on;
  if (on && !hasPeeked) {
    hasPeeked = true;
    saveShared();
  }
  render();
}
let peekTimer = null;
function stopPeekTimer() {
  clearTimeout(peekTimer);
  peekTimer = null;
}
function leavePeek() {
  if (altHeld) return;
  stopPeekTimer();
  byId('peekShield').hidden = true;
  if (peeking) setPeeking(false);
}
// The mouse has to rest there. Chrome can miss it leaving for a page, so meanwhile a shield over the pages notices it.
byId('peekEdge').onmousemove = (e) => {
  if (e.buttons || peekTimer) return;
  byId('peekShield').hidden = false;
  peekTimer = setTimeout(() => {
    stopPeekTimer();
    setPeeking(true);
  }, 250);
};
byId('peekShield').onmousemove = leavePeek;
document.documentElement.addEventListener('mouseleave', leavePeek);

/** Holding Alt for a moment shows them too. Another key soon after it makes it a shortcut, which should not. */
let altTimer = null;
let altWatch = null;
function followAlt(is) {
  if (is === 'other' && altHeld) return;
  clearTimeout(altTimer);
  altTimer = null;
  if (is === 'down') {
    if (altHeld || !canPeek() || document.querySelector('dialog[open]')) return;
    altTimer = setTimeout(() => {
      if (!canPeek() || !document.hasFocus()) return;
      altHeld = true;
      altWatch = setInterval(() => document.hasFocus() || followAlt('up'), 200); // Alt+Tab: it comes up elsewhere
      stopPeekTimer();
      setPeeking(true);
    }, 300);
  } else if (altHeld) {
    altHeld = false;
    clearInterval(altWatch);
    setPeeking(false);
  }
}

function setOnlyActive(on) {
  if (on && !soundPane()) viewMuted = false;
  if (on && !onlyActive && layout === 'focus' && large && large !== active) { // keep the large pane in view
    if (document.activeElement === active?.frame) large.frame.focus();
    active = large;
  }
  onlyActive = on && panes.length > 0;
  peeking = false;
  render();
  if (onlyActive) showBadge(active);
}

for (const button of [byId('add'), byId('empty').querySelector('.primary')]) button.onclick = addNew;
byId('previous').onclick = () => selectNext(-1);
byId('next').onclick = () => selectNext(1);
byId('single').onclick = () => setOnlyActive(true);
byId('panel').onclick = () => {
  side = PANEL_SIDES[(PANEL_SIDES.indexOf(side) + 1) % PANEL_SIDES.length];
  panelStart = 0;
  render();
};
byId('muteAll').onclick = () => {
  const mute = panes.some((p) => !isMuted(p));
  if (soundPane()) {
    viewMuted = mute;
    for (const p of panes) p.playAlong = false;
  } else for (const p of panes) p.muted = mute;
  render();
};
for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => setMode(button.dataset.mode);
byId('watch').onclick = () => setWatching(!watching);
for (const button of topbar.querySelectorAll('.group [data-layout]')) button.onclick = () => setLayout(button.dataset.layout);

const more = byId('more');
const layoutMenu = byId('layoutMenu');
const startLayoutMenu = wireLayoutMenu(layoutMenu, {
  choose(value) {
    closeLayoutMenu();
    setLayout(value);
    active?.frame.focus();
  },
  close() {
    closeLayoutMenu();
    more.focus();
  },
});
function closeLayoutMenu() {
  if (layoutMenu.hidden) return;
  layoutMenu.hidden = true;
  more.setAttribute('aria-expanded', 'false');
  if (!topbar.matches(':hover')) hideTopbar(); // it waited for the menu
}
more.onclick = () => {
  if (!layoutMenu.hidden) return closeLayoutMenu();
  layoutMenu.style.left = `${more.getBoundingClientRect().left}px`;
  layoutMenu.hidden = false;
  more.setAttribute('aria-expanded', 'true');
  startLayoutMenu(onlyActive ? null : layout);
};
more.onkeydown = (e) => { if (e.key === 'ArrowDown') more.click(); };
layoutMenu.addEventListener('focusout', (e) => {
  if (!layoutMenu.contains(e.relatedTarget) && e.relatedTarget !== more) closeLayoutMenu();
});
window.addEventListener('resize', closeLayoutMenu);
const isShortcut = (e) => ['F1', 'F9'].includes(e.key)
  || (e.altKey && !e.ctrlKey && /^(Digit[1-9]|Comma|Period|Key[LMNW]|PageUp|PageDown|ArrowLeft|ArrowRight|Home)$/.test(e.code))
  // Without Shift only where it goes to another pane: elsewhere Alt+Down opens a list on a page.
  || (e.altKey && !e.ctrlKey && (e.shiftKey || stepOf(e.code)) && /^Arrow(Up|Down)$/.test(e.code))
  // Reload this pane, not the whole grid. Ctrl+F5 and Ctrl+Shift+R still reload everything.
  || (!e.altKey && !e.shiftKey && (e.ctrlKey ? e.code === 'KeyR' : e.key === 'F5'));
const altState = (e) => (e.key !== 'Alt' ? (e.altKey ? 'other' : 'up') : e.ctrlKey || e.shiftKey || e.metaKey ? null : 'down');
window.addEventListener('keyup', (e) => {
  if (e.key !== 'Alt') return;
  if (altHeld) e.preventDefault(); // or the browser goes to its menu
  followAlt('up');
});
window.addEventListener('keydown', (e) => {
  if (!e.repeat && altState(e)) followAlt(altState(e));
  const dialog = document.querySelector('dialog[open]');
  if (e.key === 'Escape' && watching && e.target.localName !== 'input' && !dialog) setWatching(false);
  if (dialog || !isShortcut(e)) return;
  e.preventDefault();
  if (!e.repeat) shortcut(e.code, e.shiftKey);
});
window.addEventListener('resize', render);
// Coming back with the Back button can revive this page after its header rule was removed.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
fullscreen.addEventListener('change', () => {
  if (topbar.contains(document.activeElement)) document.activeElement.blur(); // it would keep the bar open
  flashUntil = 0;
  hideTopbar();
  render();
  if (watching) flashTopbar(2000); // show where the controls are, then hide them
});
// Panes swallow the mouse, so a thin strip along the top edge brings the controls back, and one
// along the top of each pane its address bar.
const hotEdge = document.querySelector('.hot-edge');
let edgeTimer = null;
/** In a window the mouse often only passes an edge, so it has to rest there for a moment. */
function restAtEdge(reveal) {
  if (watching) reveal();
  else edgeTimer ??= setTimeout(reveal, 150);
}
hotEdge.onmousemove = (e) => {
  const below = headersHide() && panes.find(({ frame }) => {
    const box = frame.getBoundingClientRect();
    return frame.style.visibility !== 'hidden' && box.top <= 0 && box.bottom > 0 && e.clientX >= box.left && e.clientX < box.right;
  });
  restAtEdge(() => {
    topbar.classList.add('revealed');
    if (below) revealHeader(below);
  });
};
// The page buttons of the Focus panel wait at the edge of the screen in the same way.
const pager = document.querySelector('.pager');
pager.onmousemove = () => pager.classList.add('revealed');
pager.onmouseleave = () => pager.classList.remove('revealed');
let flashUntil = 0;
function cancelEdge() {
  clearTimeout(edgeTimer);
  edgeTimer = null;
}
hotEdge.onmouseleave = (e) => { if (!topbar.contains(e.relatedTarget)) cancelEdge(); };
const hideTopbar = () => {
  cancelEdge();
  if (Date.now() >= flashUntil && layoutMenu.hidden) topbar.classList.remove('revealed');
  revealHeader(null);
  pager.classList.remove('revealed');
};
function revealHeader(pane) {
  for (const p of panes) p.header.classList.toggle('revealed', p === pane);
}
/** The bars stay while the mouse goes from one to the other. */
function leaveBars(e) {
  const bars = barHides() ? '.topbar, .header.revealed, .header.first' : '.header.revealed';
  if (!e.relatedTarget?.closest?.(bars)) hideTopbar();
}
/** In watch mode, shows the controls briefly so it is clear which pane is active. */
function flashTopbar(time = 1500) {
  flashUntil = Date.now() + time;
  topbar.classList.add('revealed');
  setTimeout(() => document.querySelector('.topbar:hover, .header.revealed:hover, .header.first:hover') || hideTopbar(), time + 50);
}
topbar.onmouseleave = leaveBars;

document.documentElement.classList.toggle('private', isPrivate);
const { id: tabId } = await chrome.tabs.getCurrent();
injectShim(tabId);
shareCookies();
blockNewTabs(tabId);
await checkAllowed();
await allowFraming(tabId);

const OLD_KEYS = ['mode', 'layout', 'sizes', 'large', 'pauseHidden', 'panes']; // before there were sessions
const stored = await chrome.storage.local.get(['settings', 'groups', 'tools', 'hasArranged', 'hasPeeked', ...OLD_KEYS, keyOf(sessionId)]);
const handed = isPrivate ? readPrivate() : {};
settings = { ...settings, ...stored.settings };
groups = readGroups(stored.groups);
tools = readTools(stored.tools);
hasArranged = stored.hasArranged === true;
hasPeeked = stored.hasPeeked === true;
let saved = handed.state ?? stored[keyOf(sessionId)];
if (!saved && stored.panes && !isPrivate) {
  saved = stored;
  await chrome.storage.local.remove(OLD_KEYS);
}
// A duplicated tab starts as a copy, then goes its own way.
const duplicate = (await gridTabs()).some((tab) => tab.id !== tabId && sessionOf(tab.url) === sessionId);
if (!sessionId || duplicate) sessionId = crypto.randomUUID();
history.replaceState(null, '', addressOf(sessionId)); // without what was handed over
const pendingKey = pendingKeyOf(sessionId);
const pending = handed.pending ?? (await chrome.storage.session.get(pendingKey))[pendingKey];
await chrome.storage.session.remove(pendingKey);

if (LAYOUTS.includes(saved?.layout)) layout = saved.layout;
if (saved?.mode === 'work') mode = 'work';
sizes = readSizes(saved?.sizes);
tree = readTree(saved?.tree);
if (PANEL_SIDES.includes(saved?.side)) side = saved.side;
if (saved?.pauseHidden === false && stored.settings?.pauseHidden === undefined) { // it was not a setting before
  settings.pauseHidden = false;
  saveShared();
}
syncScroll = saved?.syncScroll ?? false;
group = saved?.group ?? null;
const start = (saved?.panes ?? []).filter((p) => isWebUrl(p.url));
if (!start.length && !pending) start.push({ url: homepage(), muted: false });
start.forEach(reopen);
large = panes[saved?.large] ?? panes[0] ?? null;
function addPage({ url, watch }, muted) {
  const pane = isWebUrl(url) ? addPane(url, muted, false) : null;
  if (pane && watch) select(pane);
  return Boolean(pane);
}
if (pending) addPage(pending, !pending.watch && start.length > 0);
render();
if (barHides()) flashTopbar(3000); // show where the controls are, then hide them

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.type === 'add' && message.tabId === tabId) reply(addPage(message, !message.watch));
});
// Another Eyeful tab changed something they share.
chrome.storage.local.onChanged.addListener((changes) => {
  if (!changes.settings && !changes.groups) return;
  if (changes.groups) groups = readGroups(changes.groups.newValue);
  if (changes.settings) applySettings({ ...settings, ...changes.settings.newValue });
  else render();
});
window.addEventListener('focus', () => {
  used = Date.now();
  save();
});
