const { app, BaseWindow, BrowserWindow, WebContentsView, Menu, clipboard, dialog: systemDialog, ipcMain, nativeImage, screen, session } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { PANEL_SIDES, PEEK_LABEL, arrange, floatAt, moveDivider, peekTiles, placeOf, readSizes, readTools, readZoom, stepZoom } = require('./layout');
const { isWebUrl, toAddress, toUrl } = require('./address');
const { bare, pickSuggestions } = require('./suggest');
const { addSaved, addVisit, listAt, readBookmarks, readSites, titleVisit, toggleSaved, visitUrl } = require('./sites');
const { popupAction } = require('./popups');
const { changeGroups, readGroups } = require('./groups');
const { countPanes, dropAt, fitTree, insertPane, movePane, neighbour, readTree, removePane, resizeTree, roomiest, treeOf } = require('./tree');

const DEFAULT_SETTINGS = {
  homepage: 'https://www.youtube.com/',
  workHomepage: 'https://www.google.com/',
  startup: 'last', // or 'new'
  iconsOnly: false,
  resizeInMedia: false,
  stretchLast: false, // the last row of Auto, if it has fewer panes
  pauseHidden: true, // only in the Media mode
  perPage: 0, // panes on each page of the Focus panel; 0 is as many as fit
  hideTopbar: false, // until the mouse is at the top edge; full screen always does
  hideHeaders: false, // the same for the address bars of the panes
  rememberVisits: true, // to suggest them in the address bar
};
/** A private window is an Eyeful of its own: its pages are only in memory, and it writes down nothing. */
const isPrivate = process.argv.includes('--private');
const PARTITION = isPrivate ? 'private' : 'persist:browser'; // shared by all panes, so one sign-in covers them all
const ICON = path.join(__dirname, 'icon.ico');
const MAX_PANES = 16;
const TOPBAR_HEIGHT = 40;
const HEADER_HEIGHT = 34;
const GAP = 3;
const WIDE_GAP = 6; // easier to grab, when panes can be resized
const GRAB = 8; // in full screen, where there is no gap: the part of the panes that resizes them
const LAYOUT_MENU = { width: 350, height: 148 }; // as in style.css
const BADGE = { width: 360, height: 72 }; // the most it needs
const PAGER = 28; // the page buttons of the Focus panel
const LAYOUTS = ['auto', 'columns', 'rows', 'focus', 'custom'];
const ALLOWED_PERMISSIONS = new Set([
  'fullscreen',
  'clipboard-sanitized-write',
  'storage-access',
  'top-level-storage-access',
]);

let win;
let framesView; // bottom layer: the header strip of each pane
let toolsView; // above the panes: the floating tools of the Work mode
let gripView; // in full screen, above the edge between two panes while the mouse is there: drag it to resize them
let grip = null; // that edge: { key, index }, and `from` while it is dragged
let dropView; // above the panes while one is dragged: where it would go
let suggestView; // above everything while you edit an address: the suggestions
let peekView; // in the Single view, below the small pictures of the other panes: their labels
let badgeView; // the number of the pane you switched to
let menuView; // below the top bar: the layouts that are not in it
let topbarView; // top layer: global controls; slides over the panes in watch mode
const panes = []; // { id, view, url, title, muted, error, blocked, shown }; the order gives the pane numbers
let nextId = 1;
let activeId = null;
let mode = 'media'; // or 'work': panes can be resized, sound does not follow, and hidden pages keep running
let layout = 'auto';
let sizes = {}; // what the user resized, by divider key
let tree = null; // the boxes of the Custom layout, from tree.js
let dividers = [];
let side = 'right'; // where the focus layout puts the other panes
let panel = null; // which page of those panes shows, if they do not all fit
let panelStart = 0; // the first of them on that page
let offPage = new Set(); // ids of the panes on its other pages
let pagerRevealed = false; // in full screen
let previousLayout = 'auto'; // what Enlarge goes back to
let largeId = null; // the big pane in the focus layout
let onlyActive = false; // the Single view: just the active pane
let viewMuted = false; // the user muted the Single or Focus view
let syncScroll = false; // only in the Work mode
let tools = readTools(); // where the floating tools are, and whether they are shrunk
let toolsSize = { width: 0, height: 0 };
let toolsStay = null; // the position to keep while they shrink or grow
let settings = DEFAULT_SETTINGS;
let groups = []; // { name, layout, large, panes }
let beforeGroup = null; // the panes that opening a group replaced
let lastClosed = null; // the pane that was closed last
let undoUntil = 0; // when the Undo button goes away; the Groups window still offers it for groups
let dragging = null; // the pane that is being moved: { id, target }
let dialog = null; // the settings, groups or help window
let watching = false;
let topbarRevealed = false;
let wasAtEdge = false; // the mouse, when last checked
let wasUnder = null; // the pane whose top edge it was at then
let revealedId = null; // the pane whose address bar shows in full screen
let editing = false; // the user is typing in an address bar
let revealTimer = null;
let flashUntil = 0;
let saveTimer = null;
let sites = readSites(); // { saved, visited } for the suggestions, in a file of their own
let savedTexts = new Set(); // to find out quickly whether a page is saved
let sitesTimer = null;
let peeking = false; // the other panes show at the side of the Single view
let peek = null; // then { box, cards }
let peekWait = 0; // how often in a row the mouse was at that edge; below 0 until it has left
let altSince = 0; // when Alt went down on its own, until it comes up; held for a moment it shows them too
let hasPeeked = false; // so the user needs no hint for it
let badgeTimer = null;
let menuOpen = false;
let menuLeftAt = 0; // when a click elsewhere closed it, which can be a click on its own button
let hasArranged = false; // the user has moved a pane in the Custom layout, so needs no hint
let suggestingId = null; // the pane whose suggestions show

// ---------- saved state ----------

// The app was first called Multi Split Browser: keep the sign-ins and panes of anyone who used it then.
const firstProfile = path.join(app.getPath('appData'), 'Multi Split Browser');
if (!app.commandLine.hasSwitch('user-data-dir') && fs.existsSync(firstProfile)) app.setPath('userData', firstProfile);
/** The folder of the normal window. A private one only reads there, for the settings, groups and saved sites. */
const normalData = app.getPath('userData');
if (isPrivate) {
  const folder = `${normalData} private`;
  fs.mkdirSync(folder, { recursive: true });
  app.setPath('userData', folder);
  app.setPath('sessionData', folder);
}

const statePath = () => path.join(normalData, 'state.json');

const readPerPage = (value) => (Number.isInteger(value) && value > 0 && value < MAX_PANES ? value : 0);

function loadState() {
  try {
    const saved = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    return {
      mode: saved.mode === 'work' ? 'work' : 'media',
      layout: LAYOUTS.includes(saved.layout) ? saved.layout : 'auto',
      sizes: readSizes(saved.sizes),
      tree: readTree(saved.tree),
      side: PANEL_SIDES.includes(saved.side) ? saved.side : 'right',
      large: Number.isInteger(saved.large) ? saved.large : 0,
      syncScroll: saved.syncScroll === true,
      hasArranged: saved.hasArranged === true,
      hasPeeked: saved.hasPeeked === true,
      tools: readTools(saved.tools),
      settings: {
        homepage: isWebUrl(saved.settings?.homepage) ? saved.settings.homepage : DEFAULT_SETTINGS.homepage,
        workHomepage: isWebUrl(saved.settings?.workHomepage) ? saved.settings.workHomepage : DEFAULT_SETTINGS.workHomepage,
        startup: saved.settings?.startup === 'new' ? 'new' : 'last',
        iconsOnly: saved.settings?.iconsOnly === true,
        resizeInMedia: saved.settings?.resizeInMedia === true,
        stretchLast: saved.settings?.stretchLast === true,
        pauseHidden: (saved.settings?.pauseHidden ?? saved.pauseHidden) !== false, // it was not a setting before
        perPage: readPerPage(saved.settings?.perPage),
        hideTopbar: saved.settings?.hideTopbar === true,
        hideHeaders: saved.settings?.hideHeaders === true,
        rememberVisits: saved.settings?.rememberVisits !== false,
      },
      groups: readGroups(saved.groups),
      panes: (Array.isArray(saved.panes) ? saved.panes : [])
        .filter((p) => p && isWebUrl(p.url))
        .slice(0, MAX_PANES),
    };
  } catch {
    return {
      mode: 'media', layout: 'auto', sizes: {}, tree: null, side: 'right', large: 0, syncScroll: false, hasArranged: false, hasPeeked: false, tools: readTools(),
      settings: DEFAULT_SETTINGS, groups: [], panes: [],
    };
  }
}

/** What reopening the panes needs. */
const snapshot = () => ({
  mode,
  layout,
  sizes,
  ...(tree && { tree }),
  side,
  large: Math.max(0, panes.findIndex((p) => p.id === largeId)),
  panes: panes.map(({ url, muted, zoom, synced, playAlong }) => ({
    url, muted, ...(zoom !== 1 && { zoom }), ...(!synced && { synced }), ...(playAlong && { playAlong }),
  })),
});

function writeFile(file, data) {
  if (isPrivate) return;
  try {
    // Replaced in one step, so a crash cannot leave half a file and lose the groups.
    fs.writeFileSync(`${file}.new`, data);
    fs.renameSync(`${file}.new`, file);
  } catch (err) {
    console.error('Could not save:', err);
  }
}

function saveNow() {
  clearTimeout(saveTimer);
  writeFile(statePath(), JSON.stringify({ settings, syncScroll, hasArranged, hasPeeked, tools, groups, ...snapshot() }, null, 2));
}

// ---------- saved and visited sites ----------

const sitesPath = () => path.join(normalData, 'sites.json');

function loadSites() {
  try {
    sites = readSites(JSON.parse(fs.readFileSync(sitesPath(), 'utf8')));
  } catch {
    sites = readSites(); // there are none yet
  }
  savedTexts = new Set(sites.saved.map(({ url }) => bare(url)));
}

function saveSites() {
  if (!sitesTimer) return; // nothing changed
  clearTimeout(sitesTimer);
  sitesTimer = null;
  writeFile(sitesPath(), JSON.stringify(sites));
}

function changeSites(change) {
  sites = { ...sites, ...change };
  if (change.saved) savedTexts = new Set(sites.saved.map(({ url }) => bare(url)));
  clearTimeout(sitesTimer);
  sitesTimer = setTimeout(saveSites, 2000);
}

/** Remembers the page a pane went to. Homepages and reopened panes set `visit` first, so only what you open counts. */
function countVisit(pane) {
  const url = visitUrl(pane.url);
  const { typed } = pane;
  pane.typed = false;
  if (!url || url === pane.visit) return;
  pane.visit = url;
  if (settings.rememberVisits && !isPrivate) changeSites({ visited: addVisit(sites.visited, url, { typed }) });
}

/** For the settings. Returns a message for the user, or null if they changed their mind. */
async function runSites(action) {
  if (action === 'import') {
    const { canceled, filePaths: [file] } = await systemDialog.showOpenDialog(dialog ?? win, {
      title: 'Import bookmarks',
      filters: [{ name: 'Bookmarks', extensions: ['html', 'htm'] }],
      properties: ['openFile'],
    });
    if (canceled || !file) return null;
    let found;
    try {
      found = readBookmarks(fs.readFileSync(file, 'utf8'));
    } catch {
      return 'This file could not be read.';
    }
    if (!found) return 'This is not a bookmarks file. In your browser, open the bookmark manager and choose Export bookmarks.';
    const before = sites.saved.length;
    changeSites({ saved: addSaved(sites.saved, found) });
    publish();
    const added = sites.saved.length - before;
    return added ? `Added ${added} saved ${added === 1 ? 'site' : 'sites'}.` : 'There were no new sites in this file.';
  }
  if (action === 'clearVisited') {
    changeSites({ visited: [] });
    saveSites();
    return 'Visited sites cleared.';
  }
  if (action === 'clearSaved') {
    if (!sites.saved.length) return 'There are no saved sites.';
    const { response } = await systemDialog.showMessageBox(dialog ?? win, {
      type: 'warning',
      message: `Remove all ${sites.saved.length} saved sites?`,
      detail: 'This cannot be undone.',
      buttons: ['Remove all', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response !== 0) return null;
    changeSites({ saved: [] });
    saveSites();
    publish();
    return 'Saved sites removed.';
  }
  return null;
}

/** Shows the suggestions for a pane's address box, or hides them if there are none. */
function showSuggestions(pane, { items, box }) {
  if (!items.length) return hideSuggestions();
  const [width, height] = win.getContentSize();
  suggestingId = pane.id;
  suggestView.webContents.send('suggestions', pane.id, items);
  suggestView.setBounds(listAt(box, items.length, { width, height }));
  win.contentView.addChildView(suggestView); // on top
  suggestView.setVisible(true);
}

function hideSuggestions() {
  suggestingId = null;
  suggestView.setVisible(false);
}

// ---------- layout and UI state ----------

/** Whether the top bar only shows with the mouse at the top edge. Without panes there is nothing else to use. */
const barHides = () => watching || (settings.hideTopbar && panes.length > 0);
/** Whether a pane's address bar only shows with the mouse at the top of the pane. */
const headersHide = () => watching || settings.hideHeaders;

const canResize = () => mode === 'work' || settings.resizeInMedia || (layout === 'custom' && !onlyActive);

function relayout() {
  if (!win) return;
  const [width, height] = win.getContentSize();
  updatePolling();
  const top = barHides() ? 0 : TOPBAR_HEIGHT;
  const headerHeight = headersHide() ? 0 : HEADER_HEIGHT;
  const area = { x: 0, y: top, width, height: Math.max(0, height - top) };
  const inView = panes.filter(isInView);
  const large = inView.find((p) => p.id === largeId);
  if (layout === 'custom' && panes.length) tree = fitTree(tree, panes.length);
  // The large pane takes the first cell; the others keep their order.
  if (layout === 'focus' && large) inView.sort((a, b) => (b === large) - (a === large));
  const gap = canResize() ? WIDE_GAP : GAP;
  const arranged = arrange(layout, inView.length, area, {
    gap: watching ? 0 : gap, grab: GRAB, headerHeight, sizes: canResize() ? sizes : {}, side,
    start: panelStart, perPage: settings.perPage, pager: PAGER, overlay: watching, stretch: settings.stretchLast, tree,
  });
  panel = arranged.panel && { ...arranged.panel, hidden: watching && !pagerRevealed };
  offPage = new Set(inView.filter((_, i) => !arranged.cells[i]).map((p) => p.id));
  const cells = arranged.cells.filter(Boolean);
  const shown = inView.filter((p) => !offPage.has(p.id));
  if (offPage.has(activeId)) { // shortcuts should not act on a pane you cannot see
    const hadFocus = findPane(activeId).view.webContents.isFocused();
    activeId = large.id;
    if (hadFocus) large.view.webContents.focus();
  }
  dividers = canResize() ? arranged.dividers : [];
  placeGrip();

  framesView.setBounds({ x: 0, y: 0, width, height });
  topbarView.setBounds({ x: 0, y: 0, width, height: TOPBAR_HEIGHT });
  topbarView.setVisible(!barHides() || topbarRevealed);
  shown.forEach((pane, i) => {
    pane.cell = cells[i];
    pane.headerShown = !headersHide() || pane.id === revealedId || Boolean(pane.error); // it shows the error
    const lowered = cells[i].y === 0 && pane.headerShown && barHides() && topbarRevealed;
    pane.headerY = cells[i].y + (lowered ? TOPBAR_HEIGHT : 0); // below the top bar, which shows too
    const y = pane.headerY + (pane.headerShown ? HEADER_HEIGHT : 0);
    const bounds = { ...cells[i], y, height: Math.max(0, cells[i].y + cells[i].height - y) };
    if (watching && pagerRevealed && panel && i > 0) { // make room for the page buttons
      if (panel.axis === 'y') bounds.height = Math.max(0, Math.min(bounds.height, panel.y - y));
      else bounds.width = Math.max(0, Math.min(bounds.width, panel.x - bounds.x));
    }
    pane.page = bounds;
    pane.view.setBounds(bounds);
  });
  placePeek();
  panes.forEach(updateVisibility);
  panes.forEach(updateZoom);
  placeTools();
  publish();
}

/** Like the Focus panel, but not at the top, where the bars are, or at the right, where pages have their scroll bar. */
const peekSide = () => (side === 'top' || side === 'bottom' ? 'bottom' : 'left');
const canPeek = () => onlyActive && panes.length > 1;

/** In the Single view, puts small pictures of the other panes over the page, or takes them away. */
function placePeek() {
  const area = findPane(activeId)?.page;
  peeking &&= canPeek() && area.width > 0 && area.height > 0; // a minimized window has no size
  const { box, tiles, hasPictures } = peeking ? peekTiles(panes.length, area, peekSide()) : {};
  const others = hasPictures ? panes.filter((p) => p.id !== activeId) : [];
  const isNew = peek?.current !== activeId || others.some((p) => !p.peeked);
  for (const p of panes) p.peeked = others.includes(p);
  if (!peeking) {
    peek = null;
    return peekView.setVisible(false);
  }
  peekView.setBounds(box);
  if (isNew) win.contentView.addChildView(peekView); // above the page, and the pictures above this
  others.forEach((p) => {
    const { x, y, width, height } = tiles[panes.indexOf(p)];
    p.peekZoom = Math.max(0.25, width / area.width); // so it looks the same as when it is large
    p.view.setBounds({ x, y: y + PEEK_LABEL, width, height: height - PEEK_LABEL });
    if (isNew) win.contentView.addChildView(p.view);
  });
  if (isNew) {
    win.contentView.addChildView(toolsView);
    win.contentView.addChildView(topbarView);
  }
  peekView.setVisible(true);
  peek = {
    box,
    current: activeId,
    cards: panes.map((p, i) => ({
      id: p.id, number: i + 1, title: p.title || p.url, isAudible: !isMuted(p), isCurrent: p.id === activeId, hasPicture: hasPictures, ...tiles[i], x: tiles[i].x - box.x, y: tiles[i].y - box.y,
    })),
  };
}

/** Says which pane you switched to where nothing else does: with only one in view, or without address bars. */
function showBadge(pane) {
  if (!pane.page || !(onlyActive || headersHide())) return;
  const { x, y, width } = pane.page;
  const room = Math.min(BADGE.width, width - 24);
  badgeView.setBounds({ x: x + width - room - 12, y: y + 12, width: room, height: BADGE.height });
  win.contentView.addChildView(badgeView); // on top
  badgeView.setVisible(true);
  badgeView.webContents.send('badge', { number: panes.indexOf(pane) + 1, title: pane.title || pane.url });
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => win && badgeView.setVisible(false), 1800); // it has faded by then
}

const showsTools = () => mode === 'work' && panes.length > 0;
const toolsArea = () => {
  const [width, height] = win.getContentSize();
  const y = barHides() ? 0 : TOPBAR_HEIGHT;
  return { x: 0, y, width, height: height - y };
};
function placeTools() {
  toolsView.setVisible(showsTools());
  toolsView.setBounds({ ...floatAt(tools, toolsSize, toolsArea()), ...toolsSize });
}

/** Only the Work mode has the buttons to change the size of a page, so only there it applies. */
function updateZoom(pane) {
  const zoom = pane.peeked ? pane.peekZoom : mode === 'work' ? pane.zoom : 1;
  if (Math.abs(pane.view.webContents.getZoomFactor() - zoom) > 0.01) pane.view.webContents.setZoomFactor(zoom);
}

/** Whether panes scroll together, or whether this one takes part. */
const isSyncing = (pane) => syncScroll && mode === 'work' && pane?.synced !== false;

/** What the top bar says about something you cannot see, until you have done it once. */
function hintNow() {
  if (panes.length < 2) return '';
  if (onlyActive) return hasPeeked ? '' : `Hold Alt, or move the mouse to the ${peekSide()} edge, to see all panes`;
  return layout === 'custom' && !hasArranged ? 'Drag a pane’s number to an edge of another pane' : '';
}

/** Sends the current state to both UI layers and schedules a save. */
function publish() {
  if (!win) return;
  for (const p of panes) {
    p.view.webContents.setAudioMuted(isMuted(p));
    updatePaused(p);
    p.view.webContents.send('sync-scrolling', isSyncing(p));
  }
  const state = {
    mode,
    layout,
    dividers: watching ? [] : dividers, // in full screen the panes cover them, and there is the grip
    panel,
    side,
    watching,
    activeId,
    largeId,
    onlyActive,
    soundId: soundId(),
    revealedId,
    menuOpen,
    hint: hintNow(),
    peek: peek?.cards ?? null,
    syncing: isSyncing(),
    canBringBack: soundBefore !== null,
    groups: groups.map((g) => g.name),
    tools: {
      shown: showsTools(),
      small: tools.small,
      sync: syncScroll,
      zoom: findPane(activeId)?.zoom ?? 1,
      number: panes.findIndex((p) => p.id === activeId) + 1,
      at: floatAt(tools, toolsSize, toolsArea()),
    },
    iconsOnly: settings.iconsOnly,
    offerUndo: Date.now() >= undoUntil ? null : lastClosed ? 'pane' : beforeGroup && 'group',
    full: panes.length >= MAX_PANES,
    panes: panes.map((p) => ({
      id: p.id,
      url: p.url,
      title: p.title,
      muted: isMuted(p),
      synced: p.synced,
      saved: savedTexts.has(bare(p.url)),
      error: p.error,
      cell: p.cell,
      headerY: p.headerY,
      headerShown: p.headerShown,
      shown: p.shown,
      blocked: p.blocked,
      canGoBack: p.view.webContents.navigationHistory.canGoBack(),
      canGoForward: p.view.webContents.navigationHistory.canGoForward(),
    })),
  };
  framesView.webContents.send('state', state);
  topbarView.webContents.send('state', state);
  toolsView.webContents.send('state', state);
  dropView.webContents.send('state', state);
  gripView.webContents.send('state', state);
  suggestView.webContents.send('state', state);
  menuView.webContents.send('state', state);
  peekView.webContents.send('state', state);
  badgeView.webContents.send('state', state);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
}

// ---------- showing and hiding panes ----------

const isInView = (pane) => !onlyActive || pane.id === activeId;
const isShown = (pane) => isInView(pane) && !offPage.has(pane.id);

/** A pane that you cannot see or hear stops until you go back to it. */
const shouldPause = (pane) => settings.pauseHidden && mode === 'media' && !pane.shown && !pane.peeked && isMuted(pane);
function updatePaused(pane) {
  if (pane.paused === shouldPause(pane)) return;
  pane.paused = !pane.paused;
  (pane.paused ? pauseMedia : resumeMedia)(pane);
}

function updateVisibility(pane) {
  const shown = isShown(pane);
  pane.shown = shown;
  const visible = shown || pane.peeked;
  if (pane.visible === visible) return;
  pane.visible = visible;
  pane.view.setVisible(visible);
  if (visible && watching) fillPane(pane, true);
}

/** Runs in every frame, because players are often embedded from another site. */
function runInFrames(pane, script) {
  for (const frame of pane.view.webContents.mainFrame.framesInSubtree) {
    frame.executeJavaScript(script, true).catch(() => {}); // the frame can be gone already
  }
}

const pauseMedia = (pane) => runInFrames(pane, `{
  const paused = window.__eyefulPaused ??= new Set();
  for (const media of document.querySelectorAll('video, audio')) {
    if (!media.paused) { paused.add(media); media.pause(); }
  }
}`);

/** Resumes only what pauseMedia stopped, not what the user had paused. */
const resumeMedia = (pane) => runInFrames(pane, `{
  for (const media of window.__eyefulPaused ?? []) media.play().catch(() => {});
  window.__eyefulPaused?.clear();
}`);

/** Moves to a pane; it also becomes the large one, or the only one, if that is the current view. */
function select(pane) {
  activeId = pane.id;
  largeId = pane.id;
  if (peeking) peekWait = -1; // not again until the mouse has left the edge
  peeking = isAltHeld(); // then you can go on choosing
  relayout();
  showBadge(pane);
  pane.view.webContents.focus();
}

function selectNext(step, from = activeId) {
  if (!panes.length) return;
  const index = panes.findIndex((p) => p.id === from);
  select(panes[(index + step + panes.length) % panes.length]);
}

/**
 * Alt and an arrow bring the next pane into view in the Single and Focus views. Left and Right only do so if the other
 * panes are in a row; otherwise they go back and forward on the page.
 */
function stepOf(arrow) {
  if (panes.length < 2 || !(onlyActive || layout === 'focus')) return 0;
  const isRow = side === 'top' || side === 'bottom';
  return { top: -1, bottom: 1, ...(isRow && { left: -1, right: 1 }) }[arrow] ?? 0;
}

function setOnlyActive(on) {
  if (on && soundId() === null) viewMuted = false;
  const large = findPane(largeId);
  if (on && !onlyActive && layout === 'focus' && large && large.id !== activeId) { // keep the large pane in view
    const hadFocus = findPane(activeId)?.view.webContents.isFocused();
    activeId = large.id;
    if (hadFocus) large.view.webContents.focus();
  }
  onlyActive = on && panes.length > 0;
  peeking = false;
  relayout();
  if (onlyActive) showBadge(findPane(activeId));
}

// ---------- panes ----------

const findPane = (id) => panes.find((p) => p.id === id);

function navigate(pane, url) {
  pane.url = url;
  pane.error = null;
  // Failures are reported through did-fail-load.
  pane.view.webContents.loadURL(url).catch(() => {});
  relayout(); // an address bar that showed an error may hide again
}

/** Where new panes open. */
const homepage = () => (mode === 'work' ? settings.workHomepage : settings.homepage);

/** A new pane starts muted if you already hear another one. */
const startsMuted = () => mode === 'work' || panes.some((p) => !p.muted);

function addPane(url = homepage(), { muted = startsMuted(), activate = true, zoom = 1, synced = true, playAlong = false, reopened = url === homepage() } = {}) {
  if (panes.length >= MAX_PANES) return null;
  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, 'pane-preload.js'),
      // Otherwise every page that finishes loading makes its pane the active one.
      focusOnNavigation: false,
      // A video's own fullscreen button fills its pane instead of the whole monitor.
      disableHtmlFullscreenWindowResize: true,
    },
  });
  const pane = { id: nextId++, view, url, title: '', muted, zoom: readZoom(zoom), synced: synced !== false, playAlong: playAlong === true, paused: false, error: null, blocked: null, shown: true, visible: true, peeked: false, filled: false, typed: false, visit: reopened ? visitUrl(url) : null };
  const wc = view.webContents;
  wc.setAudioMuted(muted);
  wc.setZoomMode('isolated'); // otherwise panes on the same site would share it
  wc.on('dom-ready', () => updateZoom(pane));
  wc.on('zoom-changed', (_e, direction) => mode === 'work' && zoomPane(pane, direction === 'in' ? 1 : -1)); // Ctrl and the wheel
  handleShortcuts(wc, pane);
  // A click on its small picture only goes to the pane.
  wc.on('before-mouse-event', (event, mouse) => {
    if (!pane.peeked) return;
    event.preventDefault();
    if (mouse.type === 'mouseDown') setImmediate(() => win && panes.includes(pane) && select(pane));
  });

  const onUrl = () => {
    if (isWebUrl(wc.getURL())) pane.url = wc.getURL();
    countVisit(pane);
    publish();
  };
  wc.on('did-start-navigation', (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    if (pane.error) {
      pane.error = null;
      relayout();
    }
    pane.blocked = null;
  });
  wc.on('enter-html-full-screen', () => { pane.filled = true; });
  wc.on('leave-html-full-screen', () => { pane.filled = false; });
  wc.on('did-navigate', () => {
    pane.title = '';
    onUrl();
  });
  wc.on('did-navigate-in-page', onUrl);
  wc.on('dom-ready', () => wc.send('sync-scrolling', isSyncing(pane)));
  wc.on('dom-ready', () => { if (watching) updateScrollbars(pane); });
  wc.on('page-title-updated', (_e, title) => {
    pane.title = title;
    if (sites.visited.some((item) => item.url === pane.visit)) changeSites({ visited: titleVisit(sites.visited, pane.visit, title) });
    publish();
  });
  wc.on('did-fail-load', (_e, code, description, failedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3: superseded by another navigation
    pane.error = `Could not load ${failedUrl} (${description})`;
    relayout();
  });
  wc.on('render-process-gone', () => {
    pane.error = 'This page crashed. Reload to try again.';
    relayout();
  });
  wc.on('focus', () => {
    if (activeId === pane.id || !pane.shown) return;
    activeId = pane.id;
    publish();
  });
  // A hidden page can start playing late, for example when it finishes loading.
  wc.on('media-started-playing', () => {
    if (shouldPause(pane)) pauseMedia(pane);
  });
  // Electron shows no "Leave site?" prompt and would silently block the navigation.
  wc.on('will-prevent-unload', (e) => e.preventDefault());
  wc.on('context-menu', (_e, params) => showContextMenu(wc, params));
  wc.setWindowOpenHandler(({ url: target, disposition }) => {
    const action = popupAction(target, disposition);
    if (action === 'window') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: PARTITION } },
      };
    }
    if (action === 'pane') {
      addPane(target, { muted: true, activate: false });
    } else {
      pane.blocked = { count: (pane.blocked?.count ?? 0) + 1, url: isWebUrl(target) ? target : null };
      publish();
    }
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child) => {
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });

  makeRoom(pane);
  win.contentView.addChildView(view);
  win.contentView.addChildView(toolsView); // re-adding moves these back to the top
  win.contentView.addChildView(topbarView);
  if (activate || activeId === null) activeId = pane.id;
  largeId ??= pane.id;
  relayout();
  navigate(pane, url);
  if (activate) wc.focus();
  return pane;
}

/** Adds a pane to the list. In the Custom layout it takes half of the largest one. */
function makeRoom(pane) {
  let index = panes.length;
  if (layout === 'custom' && index && tree && countPanes(tree) === index) { // else saved panes are being opened
    const { index: at, place } = roomiest(tree, ...win.getContentSize());
    ({ tree, index } = insertPane(tree, at, place));
  }
  panes.splice(index, 0, pane);
}

/** For the Add button. In the Work mode you can type an address right away. */
function addNew() {
  const pane = addPane();
  if (pane && mode === 'work') paneCommands.address(pane);
}

function zoomPane(pane, step) {
  pane.zoom = stepZoom(pane.zoom, step);
  updateZoom(pane);
  publish();
}

function discard(pane) {
  if (pane.id === revealedId) editing = false;
  if (pane.id === suggestingId) hideSuggestions();
  panes.splice(panes.indexOf(pane), 1);
  win.contentView.removeChildView(pane.view);
  pane.view.webContents.close();
}

/** The user scrolled a pane, so move the others to the same place. */
function scrolled(event, position) {
  const pane = panes.find((p) => p.view.webContents === event.sender);
  if (!pane?.shown || !isSyncing(pane) || !(position >= 0 && position <= 1)) return;
  for (const p of panes) if (p !== pane && p.shown && isSyncing(p)) p.view.webContents.send('scroll-to', position);
}

function closePane(pane) {
  const index = panes.indexOf(pane);
  const { url, muted, zoom, synced, playAlong } = pane;
  lastClosed = { tree, url, muted, zoom, synced, playAlong, index, large: largeId === pane.id, sound: new Map(panes.map((p) => [p, p.muted])), before: soundBefore, wasMuted: soundBefore?.get(pane.id) };
  undoUntil = Date.now() + 15000;
  if (barHides()) flashUntil = Date.now() + 4000; // the Undo button is in the top bar
  setTimeout(publish, 15100);
  discard(pane);
  if (layout === 'custom') tree = removePane(tree, index);
  if (activeId === pane.id) {
    const next = panes[Math.min(index, panes.length - 1)];
    activeId = next ? next.id : null;
  }
  if (largeId === pane.id) largeId = panes[0]?.id ?? null;
  if (!panes.length) onlyActive = false;
  if (!muted) keepSound();
  relayout();
  (findPane(activeId)?.view ?? framesView).webContents.focus();
}

/** The last pane you heard has closed: go back to the sound from before it was singled out, or hear another one. */
function keepSound() {
  const isSilent = () => panes.every((p) => p.muted);
  if (isSilent() && soundBefore) {
    for (const p of panes) p.muted = soundBefore.get(p.id) ?? p.muted;
    soundBefore = null;
  }
  const active = findPane(activeId);
  if (isSilent() && active && mode === 'media') active.muted = false;
}

/** Brings back the pane that was closed last, or the panes that a group replaced. */
function undo() {
  undoUntil = 0;
  if (!lastClosed) return runGroups('undo');
  const { tree: oldTree, index, large, sound, before, wasMuted, url, ...saved } = lastClosed;
  lastClosed = null;
  if (layout === 'custom') tree = oldTree; // with room for it
  const pane = addPane(url, { ...saved, reopened: true });
  if (!pane) return;
  panes.splice(panes.indexOf(pane), 1);
  panes.splice(index, 0, pane);
  for (const [p, muted] of sound) p.muted = muted;
  soundBefore = before && new Map([...before, [pane.id, wasMuted]]);
  if (large) largeId = pane.id;
  relayout();
}

/**
 * In the Single and Focus views sound follows this pane, and panes the user turned on play along with it.
 * Each pane's own setting waits for the other views.
 */
function soundId() {
  if (mode === 'work') return null;
  if (onlyActive) return activeId;
  return layout === 'focus' ? largeId : null;
}
const isMuted = (pane) => {
  if (soundId() === null) return pane.muted;
  return pane.id === soundId() ? viewMuted : !pane.playAlong;
};

const isAlone = (pane) => panes.length > 1 && !pane.muted && panes.every((p) => p === pane || p.muted);
let soundBefore = null; // pane id -> muted, from before one pane was singled out

/** Hear only this pane, or bring back the sound from before if it already is the only one. */
function solo(pane) {
  if (soundId() !== null) {
    viewMuted = false;
    for (const p of panes) p.playAlong = false;
    return select(pane);
  }
  if (isAlone(pane)) {
    // With nothing to go back to, such as after a restart, turn everything on.
    for (const p of panes) p.muted = soundBefore ? soundBefore.get(p.id) ?? p.muted : false;
    soundBefore = null;
  } else {
    if (!soundBefore || !panes.some(isAlone)) soundBefore = new Map(panes.map((p) => [p.id, p.muted]));
    for (const p of panes) p.muted = p !== pane;
  }
  publish();
}

function setLayout(value) {
  if (value === 'custom' && !tree && panes.length) { // start from what is on the screen
    const now = treeOf(currentCells());
    tree = now.tree;
    reorder(now.order);
  }
  if (value === 'focus' && soundId() === null) viewMuted = false;
  if (value === 'focus' && (onlyActive || layout !== 'focus')) largeId = activeId ?? largeId;
  if (layout !== 'focus') previousLayout = layout;
  layout = value;
  onlyActive = false;
  relayout();
}

function setMode(value) {
  if (value === mode) return;
  // Only the Media mode has sound that follows a pane, so keep what can be heard now.
  for (const p of panes) p.muted = isMuted(p);
  const wasHome = panes.length === 1 && panes[0].url === homepage();
  viewMuted = false;
  mode = value;
  if (wasHome) navigate(panes[0], homepage()); // nothing opened yet, so start on this mode's homepage
  relayout();
}

/** Moves a divider, or without a position puts its panes back to their usual size. */
function resize({ key, index, position }) {
  const divider = dividers.find((d) => d.key === key && d.index === index);
  if (!divider) return;
  if (key.startsWith('custom')) {
    tree = resizeTree(tree, key, Number.isFinite(position) ? moveDivider(divider, position) : null);
    return relayout();
  }
  sizes = { ...sizes };
  if (Number.isFinite(position)) sizes[key] = moveDivider(divider, position);
  else delete sizes[key];
  relayout();
}

/** Puts the grip on its edge, or takes it away. */
function placeGrip() {
  const divider = grip && watching && dividers.find((d) => d.key === grip.key && d.index === grip.index);
  if (!divider) {
    grip = null;
    return gripView.setVisible(false);
  }
  const { x, y, width, height } = divider;
  gripView.setBounds({ x, y, width, height });
  if (!gripView.getVisible()) win.contentView.addChildView(gripView); // on top
  gripView.setVisible(true);
}

/** The mouse on the grip. `at` is where it is on the screen: { x, y }, or nothing when it is let go. */
function dragGrip(at) {
  const divider = grip && dividers.find((d) => d.key === grip.key && d.index === grip.index);
  if (!divider) return;
  if (!at) {
    delete grip.from;
    return findPane(activeId)?.view.webContents.focus(); // the click took it
  }
  const mouse = Number(at[divider.axis]);
  grip.from ??= divider.edges[divider.index] - mouse;
  resize({ ...grip, position: grip.from + mouse });
}

/** Makes this pane the large one, or returns to the previous layout if it already is. */
function enlarge(pane) {
  if (!onlyActive && layout === 'focus' && largeId === pane.id) {
    setLayout(previousLayout);
  } else {
    setLayout('focus');
    select(pane);
  }
}

// ---------- the menu with more layouts ----------

function openLayoutMenu(left) {
  if (menuOpen) return closeLayoutMenu();
  if (Date.now() - menuLeftAt < 250) return;
  menuOpen = true;
  menuView.setBounds({ x: Math.max(0, Math.round(left)), y: TOPBAR_HEIGHT, ...LAYOUT_MENU });
  win.contentView.addChildView(menuView); // on top
  menuView.setVisible(true);
  menuView.webContents.focus();
  menuView.webContents.send('layout-menu', onlyActive ? null : layout);
  publish();
}

function closeLayoutMenu() {
  if (!menuOpen) return;
  menuOpen = false;
  menuView.setVisible(false);
  publish();
}

// ---------- moving panes ----------

const reorder = (order) => panes.splice(0, panes.length, ...order.map((i) => panes[i]));
const shownCells = () => panes.map((p) => (p.shown ? p.cell : null));

/** The place of every pane. Those on another page of the Focus panel have none, so then as in the Auto layout. */
function currentCells() {
  if (panes.every((p) => p.shown && p.cell)) return shownCells();
  const [width, height] = win.getContentSize();
  return arrange('auto', panes.length, { x: 0, y: 0, width, height }, { headerHeight: HEADER_HEIGHT }).cells;
}

function move(from, to, place) {
  const [id, other] = [panes[from].id, panes[to].id];
  const moved = movePane({ layout, tree, count: panes.length, from, to, place });
  tree = moved.tree;
  reorder(moved.order);
  if (layout === 'focus' && [id, other].includes(largeId)) largeId = largeId === id ? other : id;
  activeId = id;
  relayout();
}

/** While a pane is dragged, shows where it would go. */
function dragTo(pane, { x, y }) {
  if (!dragging) {
    dragging = { id: pane.id, target: null };
    win.contentView.addChildView(dropView); // on top
  }
  const target = onlyActive ? null : dropAt(layout, shownCells(), Number(x), Number(y));
  dragging.target = target && panes[target.index] !== pane ? target : null;
  if (dragging.target) dropView.setBounds(dragging.target.box);
  dropView.setVisible(Boolean(dragging.target));
}

function endDrag(pane, isDropped) {
  if (!dragging) return;
  const { target } = dragging;
  dropView.setVisible(false);
  dragging = null;
  if (!isDropped || !target || !panes.includes(pane)) return;
  if (layout === 'custom') hasArranged = true;
  move(panes.indexOf(pane), target.index, target.place);
}

function moveToSide(side) {
  const from = panes.findIndex((p) => p.id === activeId);
  if (onlyActive || from < 0) return;
  const to = neighbour(shownCells(), from, side);
  if (to >= 0) move(from, to, 'middle');
}

// ---------- groups ----------

/** Swaps all the panes for a saved set. */
function openPanes(set) {
  for (const pane of [...panes]) discard(pane);
  activeId = null;
  largeId = null;
  onlyActive = false;
  viewMuted = false;
  soundBefore = null;
  lastClosed = null;
  mode = set.mode;
  sizes = set.sizes;
  tree = set.tree ?? null;
  side = set.side;
  panelStart = 0;
  layout = LAYOUTS.includes(set.layout) ? set.layout : 'auto';
  if (layout !== 'focus') previousLayout = layout;
  set.panes.forEach((p, i) => addPane(p.url, { ...p, reopened: true, muted: Boolean(p.muted), activate: i === 0 }));
  if (panes.length) select(panes[set.large] ?? panes[0]);
  else relayout();
}

/** Does what the Groups window asks for, and returns what it should show. */
function runGroups(action, name, value) {
  let error;
  if (action === 'open') {
    const group = groups.find((g) => g.name === name);
    if (group) {
      beforeGroup = panes.length ? snapshot() : null;
      undoUntil = Date.now() + 15000;
      if (barHides()) flashUntil = Date.now() + 4000; // the Undo button is in the top bar
      setTimeout(publish, 15100);
      openPanes(group);
    } else {
      error = 'That group no longer exists.';
    }
  } else if (action === 'undo') {
    if (beforeGroup) openPanes(beforeGroup);
    beforeGroup = null;
    publish();
  } else if (['save', 'update', 'rename', 'delete'].includes(action)) {
    const result = changeGroups(groups, action, String(name), action === 'rename' ? String(value) : snapshot());
    error = result.error;
    groups = result.groups ?? groups;
    publish();
    saveNow();
  }
  return { groups, canUndo: beforeGroup !== null, error };
}

// ---------- screenshots ----------

/** Pictures of the active pane or of all visible ones, with their places, and the part of the window to keep. */
async function capture(which) {
  const pane = findPane(activeId);
  const shown = which === 'all' ? panes.filter((p) => p.shown) : [pane].filter((p) => p?.shown);
  if (!shown.length) return { error: 'There is no pane to capture.' };
  const views = [...(which === 'all' ? [framesView] : []), ...shown.map((p) => p.view)]; // the address bars are below the pages
  try {
    const images = await Promise.all(views.map(async (view) => {
      const bounds = view.getBounds();
      const image = await view.webContents.capturePage();
      if (image.isEmpty()) throw new Error('empty');
      return { ...bounds, data: image.toPNG() };
    }));
    if (which !== 'all') return { images, crop: pane.view.getBounds() };
    const top = Math.min(...shown.map((p) => p.cell.y));
    const { width, height } = framesView.getBounds();
    return { images, crop: { x: 0, y: top, width, height: height - top } };
  } catch (err) {
    console.error('Could not capture:', err);
    return { error: 'That pane could not be captured.' };
  }
}

/** Copies or saves a finished screenshot. Returns a message for the user if it cannot. */
function deliver(action, bytes, name) {
  try {
    if (action === 'copy') clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(bytes)));
    else fs.writeFileSync(path.join(app.getPath('downloads'), path.basename(name)), bytes, { flag: 'wx' }); // never over another file
    return null;
  } catch (err) {
    console.error('Could not deliver the screenshot:', err);
    return action === 'copy' ? 'It could not be copied.' : 'It could not be saved.';
  }
}

function showContextMenu(wc, params) {
  const items = [];
  if (isWebUrl(params.linkURL)) {
    items.push(
      { label: 'Open link in new pane', click: () => addPane(params.linkURL, { muted: true, activate: false }) },
      { label: 'Copy link', click: () => clipboard.writeText(params.linkURL) },
    );
  }
  if (params.isEditable) items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' });
  else if (params.selectionText) items.push({ role: 'copy' });
  if (items.length) items.push({ type: 'separator' });
  items.push({ label: 'Reload', click: () => wc.reload() });
  Menu.buildFromTemplate(items).popup({ window: win });
}

// ---------- watch mode ----------

const isYouTube = (url) => /(^|\.)youtube\.com$/.test(new URL(url).hostname);

/** YouTube's player button makes the video fill its pane. Other sites are left as they are. */
function fillPane(pane, on) {
  if (!isYouTube(pane.url)) return;
  const script = on
    ? `if (/^\\/(watch|live)/.test(location.pathname) && !document.fullscreenElement)
         document.querySelector('.ytp-fullscreen-button')?.click(); 0`
    : `if (document.fullscreenElement) document.exitFullscreen(); 0`;
  pane.view.webContents.executeJavaScript(script, true).catch(() => {});
}

/** In full screen no page shows a scroll bar; the wheel and the keyboard still scroll. */
async function updateScrollbars(pane) {
  const wc = pane.view.webContents;
  const old = pane.scrollbarCss;
  pane.scrollbarCss = watching
    ? wc.insertCSS('* { scrollbar-width: none !important; }', { cssOrigin: 'user' }).catch(() => null)
    : null;
  const key = await old;
  if (key && !wc.isDestroyed()) wc.removeInsertedCSS(key).catch(() => {}); // gone if the page has changed
}

function setWatching(on) {
  if (watching === on) return;
  watching = on;
  topbarRevealed = false;
  revealedId = null;
  pagerRevealed = false;
  editing = false;
  flashUntil = on ? Date.now() + 2000 : 0; // show where the controls are, then hide them
  win.setFullScreen(on);
  relayout();
  for (const pane of panes) {
    if (pane.shown || !on) fillPane(pane, on);
    updateScrollbars(pane);
  }
}

/** Panes swallow mouse events, so follow the cursor while something waits for it. */
function updatePolling() {
  const needed = barHides() || headersHide() || canPeek();
  if (needed === Boolean(revealTimer)) return;
  clearInterval(revealTimer);
  revealTimer = needed ? setInterval(updateReveal, 100) : null;
}

/** The pane whose address bar should show with the mouse here, when they are hidden. */
function headerAt(x, y) {
  const current = findPane(revealedId);
  const over = ({ cell }, depth) => x >= cell.x && x < cell.x + cell.width && y >= cell.y && y < cell.y + depth;
  if (current?.shown) {
    // Moving along the top bar keeps the same one, so the pages below do not keep changing size.
    if (current.cell.y === 0 && y >= 2 && y < TOPBAR_HEIGHT) return revealedId;
    if (over(current, current.headerY - current.cell.y + HEADER_HEIGHT + 8)) return revealedId;
  }
  return panes.find((p) => p.shown && over(p, p.cell.y > 0 ? 8 : watching ? 2 : 6))?.id ?? null;
}

/** The edge between two panes at this place, in full screen. */
function gripAt(x, y) {
  const at = dividers.find((d) => x >= d.x && x < d.x + d.width && y >= d.y && y < d.y + d.height);
  return at ? { key: at.key, index: at.index } : null;
}

/** The page buttons of the Focus panel are at the edge of the screen. */
function isAtPager(x, y) {
  if (!panel || x < panel.x || y < panel.y || x >= panel.x + panel.width || y >= panel.y + panel.height) return false;
  if (pagerRevealed) return true;
  return panel.axis === 'y' ? y >= panel.y + panel.height - 3 : x >= panel.x + panel.width - 3;
}

/** Whether Alt is held long enough to ask for the other panes, and is not the start of another shortcut. */
const isAltHeld = () => altSince > 0 && Date.now() - altSince >= 300 && canPeek() && !dialog && !menuOpen && !editing;

/** Whether the mouse asks for the other panes in the Single view: it rests at the edge, or is on their pictures. */
function wantsPeek(x, y) {
  const area = findPane(activeId)?.page;
  if (!canPeek() || !area || dialog || menuOpen || editing) return false;
  const at = peekSide();
  const isWithin = (box, more) => x >= box.x - more && x < box.x + box.width + more && y >= box.y - more && y < box.y + box.height + more;
  if (peeking) return isWithin(peek.box, 16);
  const depth = watching ? 3 : 6;
  const isAtEdge = isWithin(area, 0)
    && (at === 'left' ? x < area.x + depth : y >= area.y + area.height - depth);
  if (!isAtEdge) peekWait = 0;
  else if (peekWait >= 0) peekWait++;
  return peekWait > 2;
}

/** Shows the controls that are waiting for the cursor. */
function updateReveal() {
  if (grip?.from !== undefined) return; // resizing
  const { x, y } = screen.getCursorScreenPoint();
  const b = win.getContentBounds();
  const inside = x >= b.x && x < b.x + b.width && y >= b.y;
  const hovering = inside && win.isFocused();
  const lowered = !headersHide() || findPane(revealedId)?.cell.y === 0 ? HEADER_HEIGHT : 0; // address bars below the top bar
  const limit = topbarRevealed ? TOPBAR_HEIGHT + lowered + 10 : watching ? 2 : 6;
  const atEdge = hovering && y < b.y + limit;
  // In a window the mouse often only passes the edge on its way from the title bar.
  const reveal = barHides() && (menuOpen || (atEdge && (watching || topbarRevealed || wasAtEdge)) || Date.now() < flashUntil);
  wasAtEdge = atEdge;
  const under = headersHide() && hovering ? headerAt(x - b.x, y - b.y) : null;
  const settled = watching || under === revealedId || under === wasUnder;
  wasUnder = under;
  const pane = editing || dragging ? revealedId : settled ? under : null;
  const pager = watching && hovering && !pane && isAtPager(x - b.x, y - b.y);
  const others = isAltHeld() || (hovering && wantsPeek(x - b.x, y - b.y));
  const canGrip = watching && hovering && !reveal && !pane && !pager && !others && !dragging && !editing && !menuOpen && !dialog;
  const wanted = canGrip ? gripAt(x - b.x, y - b.y) : null;
  if (wanted?.key !== grip?.key || wanted?.index !== grip?.index) {
    grip = wanted;
    placeGrip();
  }
  if (reveal !== topbarRevealed || pane !== revealedId || pager !== pagerRevealed || others !== peeking) {
    peeking = others;
    hasPeeked ||= others;
    topbarRevealed = reveal;
    revealedId = pane;
    pagerRevealed = pager;
    relayout();
  }
}

// ---------- settings and help ----------

/** Without a height, the window becomes as high as its content. */
function openDialog(name, title, { width = 460, height } = {}) {
  if (dialog) return dialog.focus();
  dialog = new BrowserWindow({
    parent: win,
    modal: true,
    width,
    height: height ?? 500,
    show: height !== undefined,
    useContentSize: true,
    resizable: false,
    minimizable: false,
    title,
    icon: ICON,
    backgroundColor: isPrivate ? '#2c1b4b' : mode === 'work' ? '#17322a' : '#1d2027',
    webPreferences: UI_PREFERENCES,
  });
  const opened = dialog;
  dialog.loadFile(path.join(__dirname, 'ui', `${name}.html`)).then(async () => {
    if (height !== undefined) return;
    const content = await opened.webContents.executeJavaScript("Math.ceil(document.querySelector('.settings').getBoundingClientRect().height)");
    if (opened.isDestroyed()) return;
    opened.setContentSize(width, Math.min(content, screen.getDisplayMatching(win.getBounds()).workArea.height - 60));
    opened.center();
    opened.show();
  }).catch(() => { if (!opened.isDestroyed()) opened.show(); });
  if (mode === 'work') {
    dialog.webContents.on('dom-ready', () => dialog?.webContents.executeJavaScript("document.documentElement.classList.add('work')"));
  }
  dialog.on('closed', () => { dialog = null; });
}

/** Returns the field to correct and a message for the user if the settings cannot be used. */
function saveSettings({ startup, iconsOnly, resizeInMedia, stretchLast, pauseHidden, perPage, hideTopbar, hideHeaders, rememberVisits, ...pages }) {
  const [media, work] = [pages.homepage, pages.workHomepage].map((text) => toAddress(String(text)));
  if (!media || !work) return { field: media ? 'workHomepage' : 'homepage', message: 'Enter a web address, such as youtube.com.' };
  // Show where the bar went.
  if (hideTopbar && !settings.hideTopbar) flashUntil = Date.now() + 2000;
  settings = {
    homepage: media,
    workHomepage: work,
    startup: startup === 'new' ? 'new' : 'last',
    iconsOnly: iconsOnly === true,
    resizeInMedia: resizeInMedia === true,
    stretchLast: stretchLast === true,
    pauseHidden: pauseHidden === true,
    perPage: readPerPage(perPage),
    hideTopbar: hideTopbar === true,
    hideHeaders: hideHeaders === true,
    rememberVisits: rememberVisits === true,
  };
  if (barHides()) updateReveal();
  relayout();
  saveNow();
  return null;
}

// ---------- commands (shared by buttons and shortcuts) ----------

const commands = {
  add: addNew,
  watch: () => setWatching(!watching),
  settings: () => openDialog('settings', 'Settings'),
  groups: () => openDialog('groups', 'Groups', { height: 450 }),
  undo,
  openGroup: (_pane, name) => runGroups('open', name),
  grip: (_pane, at) => dragGrip(at),
  resetGrip: () => grip && resize(grip),
  help: () => openDialog('help', 'Help', { width: 780 }),
  privateWindow: openPrivate,
  next: () => selectNext(1),
  step: (_pane, step) => selectNext(step, onlyActive ? activeId : largeId),
  previous: () => selectNext(-1),
  onlyActive: () => setOnlyActive(!onlyActive),
  single: () => setOnlyActive(true),
  syncScroll: () => {
    syncScroll = !syncScroll;
    publish();
  },
  zoom: (_pane, step) => {
    const pane = findPane(activeId);
    if (pane && mode === 'work') zoomPane(pane, Number(step));
  },
  toolsSize: (_pane, { width, height }) => {
    toolsSize = { width, height };
    if (toolsStay) tools = { ...tools, ...placeOf(toolsStay, toolsSize, toolsArea()) };
    toolsStay = null;
    placeTools();
    publish();
  },
  toolsMove: (_pane, position) => {
    tools = { ...tools, ...placeOf(position, toolsSize, toolsArea()) };
    placeTools();
    publish();
  },
  toolsSmall: (_pane, on) => {
    toolsStay = floatAt(tools, toolsSize, toolsArea()); // so the same button is still under the mouse
    tools = { ...tools, small: on === true };
    publish();
  },
  layout: (_pane, value) => {
    if (LAYOUTS.includes(value)) setLayout(value);
    if (!menuOpen) return;
    closeLayoutMenu();
    findPane(activeId)?.view.webContents.focus();
  },
  layoutMenu: (_pane, left) => openLayoutMenu(Number(left)),
  closeLayoutMenu: () => { // with the keyboard, so go on from its button
    closeLayoutMenu();
    topbarView.webContents.focus();
  },
  mode: (_pane, value) => setMode(value === 'work' ? 'work' : 'media'),
  resize: (_pane, value) => resize(value),
  moveToSide: (_pane, value) => moveToSide(value),
  panel: () => {
    side = PANEL_SIDES[(PANEL_SIDES.indexOf(side) + 1) % PANEL_SIDES.length];
    panelStart = 0;
    relayout();
  },
  turnPanel: (_pane, step) => {
    if (!panel) return;
    panelStart = Math.max(0, Math.min(panel.pages - 1, panel.page + Math.sign(step))) * panel.per;
    relayout();
  },
  muteAll: () => {
    const mute = panes.some((p) => !isMuted(p));
    if (soundId() !== null) {
      viewMuted = mute;
      for (const p of panes) p.playAlong = false;
    } else for (const p of panes) p.muted = mute;
    publish();
  },
};

const paneCommands = {
  go: (pane, text) => {
    const url = toUrl(String(text));
    hideSuggestions();
    if (url) {
      pane.typed = true;
      navigate(pane, url);
    }
    pane.view.webContents.focus();
  },
  back: (pane) => pane.view.webContents.navigationHistory.goBack(),
  forward: (pane) => pane.view.webContents.navigationHistory.goForward(),
  reload: (pane) => {
    if (pane.error) navigate(pane, pane.url);
    else pane.view.webContents.reload();
  },
  home: (pane) => {
    pane.visit = visitUrl(homepage());
    navigate(pane, homepage());
  },
  save: (pane) => {
    if (isPrivate) return; // it would be forgotten
    changeSites({ saved: toggleSaved(sites.saved, pane) });
    publish();
  },
  suggestions: showSuggestions,
  mark: (pane, index) => {
    if (pane.id === suggestingId) suggestView.webContents.send('marked', index);
  },
  pick: (pane, url) => {
    if (pane.id === suggestingId) paneCommands.go(pane, url);
  },
  mute: (pane) => {
    if (pane.id === soundId()) {
      viewMuted = !viewMuted;
      if (viewMuted) pane.playAlong = false; // or it would be back once you watch another one
    } else if (soundId() !== null) pane.playAlong = !pane.playAlong;
    else pane.muted = !pane.muted;
    publish();
  },
  select,
  solo,
  enlarge,
  sync: (pane) => {
    pane.synced = !pane.synced;
    publish();
  },
  openBlocked: (pane) => {
    if (pane.blocked?.url) addPane(pane.blocked.url, { muted: true });
  },
  close: closePane,
  dragTo,
  endDrag,
  activate: (pane) => {
    activeId = pane.id;
    publish();
  },
  editing: (pane, on) => { editing = on === true; },
  address: (pane) => {
    if (headersHide()) {
      editing = true;
      revealedId = pane.id;
      relayout();
    }
    framesView.webContents.focus();
    framesView.webContents.send('focus-address', pane.id);
  },
};

function run(name, id, value) {
  if (Object.hasOwn(commands, name)) return commands[name](null, value);
  const pane = findPane(id);
  if (pane && Object.hasOwn(paneCommands, name)) paneCommands[name](pane, value);
}

function shortcutFor(input, pane) {
  const key = input.key.toLowerCase();
  if (key === 'escape' && menuOpen) return ['closeLayoutMenu'];
  if (key === 'f11') return ['watch'];
  if (key === 'f9') return ['onlyActive'];
  if (key === 'f1') return ['help'];
  // The first Esc belongs to the page if a video fills its pane.
  if (key === 'escape' && watching && !pane?.filled) return ['watch'];
  if (input.control && input.shift && !input.alt && key === 'n') return ['privateWindow'];
  if (input.control && !input.alt && key === 'tab') return [input.shift ? 'previous' : 'next'];
  if (input.alt && !input.control) {
    if (/^Digit[1-9]$/.test(input.code)) {
      return [input.shift ? 'solo' : 'select', panes[Number(input.code.at(-1)) - 1]?.id];
    }
    const name = { Comma: 'previous', Period: 'next', KeyM: 'mute', KeyN: 'add', KeyW: 'close', KeyL: 'address' }[input.code];
    if (name) return [name, activeId];
  }
  if (input.alt && !input.control && key === 'pageup') return ['turnPanel', null, -1];
  if (input.alt && !input.control && key === 'pagedown') return ['turnPanel', null, 1];
  if (key === 'f5') return ['reload', activeId];
  const side = { arrowleft: 'left', arrowright: 'right', arrowup: 'top', arrowdown: 'bottom' }[key];
  if (side && input.alt && input.shift && !input.control) return ['moveToSide', null, side];
  if (side && input.alt && !input.control && stepOf(side)) return ['step', null, stepOf(side)];
  if (input.alt && !input.control && key === 'arrowleft') return ['back', activeId];
  if (input.alt && !input.control && key === 'arrowright') return ['forward', activeId];
  if (input.alt && !input.control && key === 'home') return ['home', activeId];
  if (mode === 'work' && input.control && !input.alt && ['+', '=', '-', '0'].includes(key)) {
    return ['zoom', null, { '-': -1, 0: 0 }[key] ?? 1];
  }
  if (!input.control || input.alt || input.shift) return null;
  if (/^[1-9]$/.test(key)) return ['select', panes[Number(key) - 1]?.id];
  const name = { t: 'add', w: 'close', l: 'address', r: 'reload', m: 'mute', d: 'save' }[key];
  return name ? [name, activeId] : null;
}

/** Keeps track of Alt on its own. Another key soon after it makes it a shortcut, which should not show the panes. */
function followAlt({ type, key, alt, control, shift, meta }) {
  if (key !== 'Alt') {
    if (type === 'keyDown' && (!alt || !isAltHeld())) altSince = 0;
  } else if (type === 'keyDown') {
    if (!altSince && !control && !shift && !meta) altSince = Date.now();
  } else {
    const wasHeld = isAltHeld();
    altSince = 0;
    if (!wasHeld || !peeking) return;
    peekWait = -1;
    peeking = false;
    relayout();
  }
}

function handleShortcuts(wc, pane) {
  wc.on('before-input-event', (event, input) => {
    if (!input.isAutoRepeat) followAlt(input);
    if (input.type !== 'keyDown') return;
    const shortcut = shortcutFor(input, pane);
    if (!shortcut) return;
    event.preventDefault();
    if (input.isAutoRepeat) return;
    // Deferred because closing a pane inside its own input event would destroy it mid-dispatch.
    setImmediate(() => win && run(...shortcut));
  });
}

// ---------- startup ----------

/** The preload marks the page as private, which makes it purple. */
const UI_PREFERENCES = { preload: path.join(__dirname, 'preload.js'), additionalArguments: isPrivate ? ['--private-window'] : [] };

function createUiView(file) {
  const view = new WebContentsView({ webPreferences: UI_PREFERENCES });
  view.webContents.loadFile(path.join(__dirname, 'ui', file));
  view.webContents.on('did-finish-load', publish);
  handleShortcuts(view.webContents);
  return view;
}

function configureSession() {
  const ses = session.fromPartition(PARTITION);
  // Some sites turn away unknown browsers, so drop the app and Electron tokens.
  ses.setUserAgent(ses.getUserAgent().replace(/ (?!Chrome|Safari|AppleWebKit|Mozilla)[^\s/()]+\/[\d.]+(?= Chrome)/g, '').replace(/ Electron\/\S+/, ''));
  ses.setPermissionRequestHandler((_wc, permission, done) => done(ALLOWED_PERMISSIONS.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));
}

/** Opens the private window, or goes to the one that is open. */
function openPrivate() {
  if (isPrivate) return;
  const args = app.isPackaged ? ['--private'] : [app.getAppPath(), '--private'];
  if (app.commandLine.hasSwitch('user-data-dir')) args.push(`--user-data-dir=${normalData}`);
  spawn(process.execPath, args, { detached: true, stdio: 'ignore' }).on('error', (err) => console.error(err)).unref();
}

/** The browser itself leaves some files, such as compiled graphics code. They go before the next private window opens. */
function cleanPrivateFolder() {
  const folder = app.getPath('userData');
  for (const name of fs.readdirSync(folder)) {
    try {
      fs.rmSync(path.join(folder, name), { recursive: true });
    } catch { /* in use by this window */ }
  }
}

function createWindow() {
  const saved = loadState();
  if (isPrivate) Object.assign(saved, { mode: 'media', layout: 'auto', sizes: {}, tree: null, panes: [] });
  loadSites();
  mode = saved.mode;
  layout = saved.layout;
  sizes = saved.sizes;
  tree = saved.tree;
  side = saved.side;
  syncScroll = saved.syncScroll;
  hasArranged = saved.hasArranged;
  hasPeeked = saved.hasPeeked;
  tools = saved.tools;
  settings = saved.settings;
  groups = saved.groups;
  win = new BaseWindow({ width: 1280, height: 800, title: isPrivate ? 'Eyeful (private)' : 'Eyeful', icon: ICON, backgroundColor: '#15171c' });
  framesView = createUiView('frames.html');
  toolsView = createUiView('tools.html');
  toolsView.setBackgroundColor('#00000000'); // its corners are round
  gripView = createUiView('grip.html');
  gripView.setVisible(false);
  dropView = createUiView('drop-mark.html');
  dropView.setBackgroundColor('#00000000');
  dropView.setVisible(false);
  suggestView = createUiView('suggestions.html');
  suggestView.setBackgroundColor('#00000000');
  suggestView.setVisible(false);
  peekView = createUiView('peek.html');
  peekView.setBackgroundColor('#00000000');
  peekView.setVisible(false);
  badgeView = createUiView('badge.html');
  badgeView.setBackgroundColor('#00000000');
  badgeView.setVisible(false);
  menuView = createUiView('layout-menu.html');
  menuView.setBackgroundColor('#00000000');
  menuView.setVisible(false);
  menuView.webContents.on('blur', () => {
    if (menuOpen) menuLeftAt = Date.now();
    if (win) closeLayoutMenu();
  });
  topbarView = createUiView('topbar.html');
  win.contentView.addChildView(framesView);
  win.contentView.addChildView(toolsView);
  win.contentView.addChildView(gripView);
  win.contentView.addChildView(dropView);
  win.contentView.addChildView(suggestView);
  win.contentView.addChildView(menuView);
  win.contentView.addChildView(peekView);
  win.contentView.addChildView(badgeView);
  win.contentView.addChildView(topbarView);
  win.maximize();

  win.on('blur', () => { altSince = 0; }); // Alt+Tab: it comes up elsewhere
  win.on('resize', () => {
    hideSuggestions();
    closeLayoutMenu();
    relayout();
  });
  win.on('leave-full-screen', () => setWatching(false));
  win.on('close', () => {
    saveNow();
    saveSites();
  });
  win.on('closed', () => {
    clearInterval(revealTimer);
    clearTimeout(saveTimer);
    clearTimeout(sitesTimer);
    clearTimeout(badgeTimer);
    win = null;
    app.quit();
  });

  const reopen = !isPrivate && settings.startup === 'last' && saved.panes.length > 0;
  const start = reopen ? saved.panes : [{ url: homepage() }];
  start.forEach((p, i) => addPane(p.url, { ...p, reopened: true, muted: Boolean(p.muted), activate: i === 0 }));
  largeId = (panes[saved.large] ?? panes[0]).id;
  if (barHides()) flashUntil = Date.now() + 3000; // show where the controls are, then hide them
  relayout();
}

// Two instances would fight over the same profile and saved state. The private window has a folder of its own.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    if (isPrivate) cleanPrivateFolder();
    if (app.isPackaged) { // in the menu of Eyeful's button on the taskbar
      app.setUserTasks([{
        program: process.execPath, arguments: '--private', iconPath: process.execPath, iconIndex: 0,
        title: 'New private window', description: 'Its sign-ins and pages are forgotten when you close it',
      }]);
    }
    configureSession();
    ipcMain.on('scrolled', scrolled);
    // Everything else may only come from Eyeful's own windows, never from a website.
    const isOurs = (e) => e.senderFrame?.url.startsWith('file:');
    const handle = (channel, action) => ipcMain.handle(channel, (e, ...args) => (isOurs(e) ? action(...args) : null));
    ipcMain.on('command', (e, name, id, value) => win && isOurs(e) && run(name, id, value));
    handle('get-settings', () => settings);
    handle('save-settings', saveSettings);
    handle('groups', runGroups);
    handle('suggest', (text) => pickSuggestions(sites.visited, String(text), { saved: sites.saved }));
    handle('sites', runSites);
    handle('capture', capture);
    handle('deliver', deliver);
    createWindow();
  });
}
