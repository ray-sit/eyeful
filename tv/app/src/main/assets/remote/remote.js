// The remote control: draws what the TV reports, and sends it commands.
import { toUrl } from './address.js';

const byId = (id) => document.getElementById(id);
const status = byId('status');
let key = readKey();
let state = null;
let chosen = 0; // the pane whose buttons are shown
let newerThan = null; // a pane was added, and is chosen as soon as the TV has it
let isFlicking = false; // the chosen pane is the one the TV has just gone to
let isTouching = false; // the touchpad has the whole page

/** The key is in the QR code's link. It is kept, so the page also works from a bookmark or after a reload. */
function readKey() {
  const given = location.hash.slice(1);
  if (given) {
    localStorage.setItem('key', given);
    history.replaceState(null, '', '/'); // not in the address, where others could see it
  }
  return given || localStorage.getItem('key') || '';
}

async function ask(path, options = {}) {
  const answer = await fetch(path, { ...options, headers: { Authorization: `Bearer ${key}` } });
  if (answer.status === 401) {
    askForCode();
    throw new Error('Not connected');
  }
  if (!answer.ok) throw new Error('The TV did not understand that.');
  return answer;
}

/** Without the key from the QR code, the number on the TV gives it. */
function askForCode() {
  key = '';
  leaveTouchpad();
  byId('pair').hidden = false;
  document.querySelector('main').hidden = true;
  byId('code').focus();
}
byId('pair').onsubmit = async (e) => {
  e.preventDefault();
  status.textContent = 'Connecting…';
  status.className = '';
  try {
    const answer = await fetch('/api/pair', { method: 'POST', body: JSON.stringify({ code: byId('code').value }) });
    if (!answer.ok) throw new Error('That is not the number on the TV.');
    ({ key } = await answer.json());
    localStorage.setItem('key', key);
    byId('pair').hidden = true;
    byId('code').value = '';
    follow();
    if (isLive) watchLive();
  } catch (error) {
    say(error);
  }
};

/** One after the other, because two requests at once can arrive in the wrong order. */
let last = Promise.resolve();
function send(command) {
  last = last.then(() => ask('/api/command', { method: 'POST', body: JSON.stringify(command) })).catch(say);
  return last;
}
const run = (name, more) => send({ do: name, id: chosen, ...more });

function say(error) {
  status.textContent = error instanceof TypeError ? 'The TV does not answer. Is Eyeful open on it?' : error.message;
  status.className = 'bad';
}

/** Waits for news from the TV, again and again. */
async function follow() {
  while (key) {
    try {
      state = await (await ask(`/api/state?since=${state?.version ?? -1}`)).json();
      status.textContent = 'Connected';
      status.className = 'good';
      setLost(false);
      draw();
    } catch (error) {
      say(error);
      setLost(true);
      state = null; // the TV counts from the start if it was opened again
      await new Promise((resolve) => { setTimeout(resolve, 2000); });
    }
  }
}

/** Without the TV nothing here works, so it should not look as if it did. */
function setLost(isLost) {
  document.querySelector('main').inert = byId('touchpad').inert = isLost;
  if (isLost) for (const sheet of document.querySelectorAll('dialog')) sheet.close();
}

const nameOf = (pane) => pane.title.replace(/^[\s–-]+/, '') || new URL(pane.url).hostname; // "- YouTube" while it loads
const paneOf = (id) => state?.panes.find((pane) => pane.id === id);

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}
const inPane = (what) => byId('pane').querySelector(`.buttons [data-do=${what}]`);
const label = (button, name, text) => button.replaceChildren(icon(name), text);

function draw() {
  document.querySelector('main').hidden = isTouching;
  if (newerThan !== null && state.active > newerThan) {
    chosen = state.active;
    newerThan = null;
  }
  if (isFlicking || !paneOf(chosen)) chosen = state.active;
  const count = state.panes.length;
  drawPanes(byId('tv'), true);
  drawPanes(byId('tabs'), false);
  byId('layouts').hidden = count < 2;
  byId('flick').hidden = !canFlick();
  if (!count && isLive) showLive(false);
  for (const button of document.querySelectorAll('[data-live]')) button.hidden = !count;
  for (const button of document.querySelectorAll('[data-layout]')) {
    const on = button.dataset.layout === state.layout;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  const others = byId('other-layouts');
  const other = document.querySelector(`#layouts-sheet [data-layout=${state.layout}]`);
  others.classList.toggle('on', Boolean(other));
  others.replaceChildren(other ? other.querySelector('svg').cloneNode(true) : icon('more'));
  others.setAttribute('aria-label', other ? `More layouts, ${other.textContent} selected` : 'More layouts');
  byId('add').querySelector('button').disabled = count >= state.max;
  byId('full').hidden = count < state.max;
  document.body.classList.toggle('private', Boolean(state.private));
  document.querySelector('h1').textContent = state.private ? 'Private' : 'Eyeful';
  drawSaved();
  const pane = paneOf(chosen);
  byId('pane').hidden = !pane;
  byId('here').hidden = !pane?.cell || count < 2;
  if (!pane) {
    leaveTouchpad();
    byId('more-sheet').close();
    return;
  }
  if (pane.cell) putAt(byId('here'), pane.cell);
  drawPane(pane, state.panes.indexOf(pane), count);
}

function drawPane(pane, at, count) {
  const others = state.panes.filter((other) => other !== pane);
  byId('pane').classList.toggle('heard', !pane.muted);
  byId('number').textContent = at + 1;
  for (const title of [byId('name'), byId('more-name'), byId('touchpad').querySelector('h2')]) title.textContent = nameOf(pane);
  byId('video').textContent = pane.problem ? '' : pane.loading && !pane.video ? 'Loading' : describe(pane.video);
  byId('close').setAttribute('aria-label', `Close ${nameOf(pane)}`);
  const isStarred = state.stars.some(({ url }) => url === pane.url);
  byId('star').classList.toggle('starred', isStarred);
  byId('star').setAttribute('aria-pressed', isStarred);
  byId('star').setAttribute('aria-label', `Star ${nameOf(pane)}`);
  byId('ask').hidden = !pane.asks || Boolean(pane.problem);
  byId('ask-site').textContent = pane.asks ? new URL(pane.asks).hostname : '';
  byId('problem').hidden = !pane.problem;
  byId('problem').querySelector('p').textContent = `${pane.problem}.`;
  const isPlaying = pane.video && !pane.video.paused;
  label(inPane('play'), isPlaying ? 'pause' : 'play', isPlaying ? 'Pause' : 'Play');
  inPane('play').disabled = !pane.video;
  label(inPane('mute'), pane.muted ? 'muted' : 'sound', pane.muted ? 'Unmute' : 'Mute');
  inPane('mute').classList.toggle('audible', !pane.muted);
  label(inPane('fill'), pane.filled ? 'page' : 'fill', pane.filled ? 'Show page' : 'Fill pane');
  inPane('fill').disabled = !pane.video?.height && !pane.filled; // without a picture there would only be black
  inPane('watch').hidden = state.layout !== 'focus' || pane.id === state.large;
  inPane('hearOnly').hidden = others.every((other) => other.muted);
  label(inPane('hearOnly'), 'only', pane.muted ? 'Hear only this' : 'Mute others');
  // An odd one at the end gets the whole row.
  const shown = [...byId('pane').querySelectorAll('.buttons button')].filter((button) => getComputedStyle(button).display !== 'none');
  shown.forEach((button, i) => button.classList.toggle('last', shown.length % 2 === 1 && i === shown.length - 1));
  const more = byId('more-sheet');
  more.querySelector('[data-do=phone]').textContent = pane.phone ? 'Use the desktop version' : 'Use the phone version';
  more.querySelector('[data-move="-1"]').disabled = at === 0;
  more.querySelector('[data-move="1"]').disabled = at === count - 1;
  const address = byId('open').querySelector('input');
  if (document.activeElement !== address) address.value = pane.url;
}

/** Only what you may want to do something about. */
function describe(video) {
  if (!video) return 'No video found';
  if (video.paused) return 'Paused';
  if (video.waiting) return 'Loading';
  return video.late > 20 ? 'Stuttering' : '';
}

function putAt(element, [x, y, width, height]) {
  Object.assign(element.style, { left: `${x / 10}%`, top: `${y / 10}%`, width: `${width / 10}%`, height: `${height / 10}%` });
}

/** The panes as a map of the TV, or as a row of tabs. */
function drawPanes(list, isMap) {
  // The buttons stay the same ones, so that news from the TV during a tap does not swallow it.
  const old = new Map([...list.querySelectorAll('button')].map((button) => [button.dataset.id, button]));
  list.querySelector('.none')?.remove();
  for (const [id, button] of old) if (!state.panes.some((pane) => String(pane.id) === id)) button.remove();
  if (!state.panes.length && isMap) {
    const none = document.createElement('p');
    none.className = 'none';
    const [logo, title] = [document.createElement('img'), document.createElement('b')];
    Object.assign(logo, { src: 'icon.svg', alt: '', width: 56, height: 56 });
    title.textContent = 'Nothing on the TV yet';
    none.append(logo, title, 'Add an address or a search.');
    list.append(none);
  }
  // In Single the others are behind the one in view, so on the map they get a row at the bottom.
  const hidden = state.panes.filter((pane) => !pane.cell);
  state.panes.forEach((pane, i) => {
    const button = old.get(String(pane.id)) ?? document.createElement('button');
    if (isMap) {
      const [x, y, width, height] = pane.cell ?? [(1000 / hidden.length) * hidden.indexOf(pane), 760, 1000 / hidden.length, 240];
      const room = pane.cell && hidden.length ? 0.76 : 1;
      putAt(button, [x, y * room, width, height * room]);
    }
    button.dataset.id = pane.id;
    button.classList.toggle('on', pane.id === chosen);
    button.classList.toggle('heard', !pane.muted);
    button.classList.toggle('asks', Boolean(pane.asks || pane.problem));
    button.setAttribute('aria-pressed', pane.id === chosen);
    button.setAttribute('aria-label', `Pane ${i + 1}, ${nameOf(pane)}, ${pane.muted ? 'muted' : 'has sound'}${pane.problem ? ", can't load" : pane.asks ? ', has a question' : ''}`);
    const [mark, name] = [document.createElement('span'), document.createElement('span')];
    mark.className = 'mark';
    mark.append(String(i + 1), icon(pane.muted ? 'muted' : 'sound'));
    name.className = 'name';
    name.textContent = pane.problem ? "Can't load" : pane.asks ? 'Has a question' : nameOf(pane);
    button.replaceChildren(mark, name);
    button.onclick = () => choose(pane.id);
    if (list.children[i] !== button) list.insertBefore(button, list.children[i] ?? null);
  });
}

function choose(id) {
  isFlicking = false;
  if (chosen === id && state.active === id) return;
  chosen = id;
  draw();
  send({ do: 'select', id });
}

/** Shows that a button was pressed until the TV has the command. */
async function press(button, command) {
  button.closest('dialog')?.close();
  button.setAttribute('aria-busy', 'true');
  await command;
  button.removeAttribute('aria-busy');
}

for (const button of document.querySelectorAll('[data-layout]')) button.onclick = () => press(button, send({ do: 'layout', value: button.dataset.layout }));
for (const button of document.querySelectorAll('[data-do]')) button.onclick = () => press(button, run(button.dataset.do));
for (const button of document.querySelectorAll('[data-move]')) {
  button.onclick = () => press(button, run('move', { to: state.panes.findIndex((pane) => pane.id === chosen) + Number(button.dataset.move) }));
}
for (const button of document.querySelectorAll('[data-open]')) button.onclick = () => byId(button.dataset.open).showModal();
for (const button of document.querySelectorAll('[data-dismiss]')) button.onclick = () => button.closest('dialog').close();
for (const sheet of document.querySelectorAll('dialog')) sheet.onclick = (e) => { if (e.target === sheet && !isInside(sheet, e)) sheet.close(); };
function isInside(element, { clientX, clientY }) {
  const box = element.getBoundingClientRect();
  return clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
}

// ---------- flicking through the panes, in Focus and Single ----------

const canFlick = () => state?.panes.length > 1 && ['focus', 'single'].includes(state.layout);

/** The TV works out which pane is next, so that quick presses all count. */
function flick(by) {
  isFlicking = true;
  return send({ do: 'flick', by });
}
for (const button of document.querySelectorAll('[data-flick]')) button.onclick = () => press(button, flick(Number(button.dataset.flick)));

let swipe = null;
let hasSwiped = false;
byId('tv').addEventListener('pointerdown', (e) => {
  hasSwiped = false;
  swipe = canFlick() && e.isPrimary && e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY } : null;
});
byId('tv').addEventListener('pointerup', (e) => {
  const [x, y] = swipe ? [e.clientX - swipe.x, e.clientY - swipe.y] : [0, 0];
  swipe = null;
  if (Math.abs(x) < 40 || Math.abs(x) < Math.abs(y)) return;
  hasSwiped = true;
  flick(x < 0 ? 1 : -1);
});
byId('tv').addEventListener('pointercancel', () => { swipe = null; });
byId('tv').addEventListener('click', (e) => { if (hasSwiped) e.stopPropagation(); hasSwiped = false; }, true); // a swipe is not a tap as well
document.addEventListener('keydown', (e) => {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!by || !canFlick() || isTouching || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.target.closest('input, dialog, #mirror')) return;
  e.preventDefault();
  flick(by);
});

function add(pane) {
  isFlicking = false;
  newerThan = Math.max(0, ...state.panes.map(({ id }) => id));
  send({ do: 'add', ...pane });
}

let undoTimer = 0;
function offerUndo(text, action) {
  const undo = byId('undo');
  (document.querySelector('dialog[open]') ?? document.body).append(undo); // a dialog covers everything outside it
  undo.querySelector('span').textContent = text;
  undo.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undo.hidden = true; }, 6000);
  undo.querySelector('button').onclick = () => {
    undo.hidden = true;
    action();
  };
}
byId('close').onclick = () => {
  const pane = paneOf(chosen);
  if (!pane) return; // already closed, and the TV has not said so yet
  const to = state.panes.indexOf(pane);
  run('close');
  offerUndo(`Closed ${nameOf(pane)}`, () => add({ url: pane.url, phone: pane.phone, to }));
};
byId('add').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const url = toUrl(input.value);
  if (!url) return;
  add({ url });
  input.value = '';
  input.blur();
};
byId('open').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const url = toUrl(input.value);
  input.blur();
  if (url) run('open', { url });
  byId('more-sheet').close();
};
byId('type').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  if (input.value) run('type', { text: input.value });
  input.value = '';
};
for (const button of document.querySelectorAll('[data-press]')) button.onclick = () => run('press', { key: button.dataset.press });
function leaveTouchpad() {
  isTouching = false;
  byId('touchpad').hidden = true;
  byId('pane').querySelector('.title').after(byId('messages'));
}
byId('use').onclick = () => {
  if (paneOf(chosen)?.filled) run('fill'); // to use the page you have to see it
  isTouching = true;
  byId('touchpad').hidden = false;
  byId('pad').before(byId('messages')); // they matter here too: a link may go to another site
  document.querySelector('main').hidden = true;
  run('point', { x: 0, y: 0 }); // shows where the pointer is
};
byId('done').onclick = () => {
  leaveTouchpad();
  draw();
};

// ---------- starred sites and groups, which the TV keeps ----------

const sheet = byId('saved-sheet');
let isEditing = false;
let drawn = '';

byId('star').onclick = () => {
  const pane = paneOf(chosen);
  if (!pane) return;
  const isStarred = state.stars.some(({ url }) => url === pane.url);
  press(byId('star'), send(isStarred ? { do: 'unstar', url: pane.url } : { do: 'star', url: pane.url, title: nameOf(pane) }));
  if (isStarred) offerUndo('Star removed', () => send({ do: 'undoKeep' }));
};

function drawSaved() {
  const { stars, groups, panes, max } = state;
  const isEmpty = !stars.length && !groups.length;
  if (isEmpty) isEditing = false;
  const isFull = panes.length >= max;
  const next = JSON.stringify([stars, groups, isEditing, isFull]);
  byId('save-group').hidden = !panes.length || isEditing;
  if (next === drawn) return; // the TV has news every few seconds, and a new button would swallow a tap
  drawn = next;
  byId('nothing-saved').hidden = !isEmpty;
  byId('edit').hidden = isEmpty;
  byId('edit').textContent = isEditing ? 'Done' : 'Edit';
  byId('edit').setAttribute('aria-pressed', isEditing);
  drawList(byId('groups'), groups.map(({ name, detail }, i) => ({
    name, detail, open: () => openGroup(name),
    rename: { do: 'renameGroup', name }, up: { do: 'moveGroup', name, to: i - 1 }, remove: { do: 'removeGroup', name },
  })));
  drawList(byId('stars'), stars.map(({ url, title }, i) => ({
    name: title, detail: new URL(url).hostname.replace(/^www\./, ''), isFull, open: () => add({ url }),
    rename: { do: 'star', url }, up: { do: 'moveStar', url, to: i - 1 }, remove: { do: 'unstar', url },
  })));
}

function drawList(list, items) {
  list.previousElementSibling.hidden = !items.length;
  list.replaceChildren(...items.map((item, i) => (isEditing ? editorOf(item, i) : rowOf(item))));
}

function rowOf(item) {
  const row = document.createElement('button');
  row.className = 'saved';
  row.disabled = Boolean(item.isFull);
  const [name, detail] = [document.createElement('b'), document.createElement('span')];
  name.textContent = item.name;
  detail.textContent = item.detail;
  row.append(name, detail);
  row.onclick = () => {
    sheet.close();
    item.open();
  };
  return row;
}

function editorOf(item, i) {
  const row = document.createElement('div');
  row.className = 'field';
  const input = document.createElement('input');
  Object.assign(input, { value: item.name, maxLength: 200, ariaLabel: `Name of ${item.name}` });
  input.onchange = () => {
    if (input.value.trim()) send({ ...item.rename, title: input.value });
    else input.value = item.name;
  };
  input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
  const [up, remove] = ['up', 'close'].map((name) => {
    const button = document.createElement('button');
    button.append(icon(name));
    return button;
  });
  up.disabled = i === 0;
  up.ariaLabel = `Move ${item.name} up`;
  up.onclick = () => send(item.up);
  remove.ariaLabel = `Remove ${item.name}`;
  remove.onclick = () => {
    send(item.remove);
    offerUndo(`Removed ${item.name}`, () => send({ do: 'undoKeep' }));
  };
  row.append(input, up, remove);
  return row;
}

function openGroup(name) {
  const hadPanes = state.panes.length > 0;
  isFlicking = false;
  send({ do: 'openGroup', name });
  if (hadPanes) offerUndo(`Opened ${name}`, () => send({ do: 'undoOpen' }));
}

byId('edit').onclick = () => {
  isEditing = !isEditing;
  drawSaved();
};
sheet.onclose = () => {
  isEditing = false;
  if (state) drawSaved();
};
byId('save-group').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  if (!input.value.trim()) return input.focus();
  send({ do: 'saveGroup', name: input.value });
  input.value = '';
  input.blur();
};

// ---------- touchpad ----------

const pad = byId('pad');
const fingers = new Map();
let moved = 0; // pixels since the first finger came down
let most = 0; // fingers at once
let waiting = { x: 0, y: 0, scroll: 0 };
let isSending = false;

/** One request at a time, with everything that happened since the last one. */
async function flush() {
  if (isSending) return;
  isSending = true;
  while (waiting.x || waiting.y || waiting.scroll) {
    const { x, y, scroll } = waiting;
    waiting = { x: 0, y: 0, scroll: 0 };
    if (x || y) await run('point', { x, y });
    if (scroll) await run('scroll', { y: scroll });
  }
  isSending = false;
}
pad.onpointerdown = (e) => {
  pad.setPointerCapture(e.pointerId);
  if (!fingers.size) moved = most = 0;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  most = Math.max(most, fingers.size);
};
pad.onpointermove = (e) => {
  const last = fingers.get(e.pointerId);
  if (!last) return;
  const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved += Math.hypot(dx, dy);
  if (moved < 6) return; // a tap is never quite still
  if (fingers.size > 1) {
    waiting.scroll += dy / 60;
  } else if (most === 1) {
    waiting.x += dx / pad.clientWidth;
    waiting.y += dy / pad.clientHeight;
  }
  flush();
};
pad.onpointerup = (e) => {
  if (fingers.delete(e.pointerId) && !fingers.size && most === 1 && moved < 6) run('tap');
};
pad.onpointercancel = (e) => fingers.delete(e.pointerId);

// ---------- live picture of the TV ----------

const mirror = byId('mirror');
const picture = mirror.querySelector('img');
let isLive = false;

function showLive(on) {
  isLive = on;
  mirror.hidden = byId('live-hint').hidden = !on;
  byId('tv').hidden = on;
  document.body.classList.toggle('live', on);
  for (const button of document.querySelectorAll('[data-live]')) {
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  mirror.classList.toggle('waiting', on); // until the first picture is here
  if (on) watchLive();
}

/** The next picture comes after this one, so a slow network gives fewer pictures and not a delay. */
let isWatching = false;
async function watchLive() {
  if (isWatching) return;
  isWatching = true;
  while (isLive && key) {
    if (!document.hidden) {
      try {
        const next = URL.createObjectURL(await (await ask('/api/picture')).blob());
        const old = picture.src;
        picture.src = next;
        await picture.decode();
        mirror.classList.remove('waiting');
        URL.revokeObjectURL(old);
      } catch {
        await new Promise((resolve) => { setTimeout(resolve, 1500); });
      }
    }
    await new Promise((resolve) => { setTimeout(resolve, 250); });
  }
  isWatching = false;
}

/** The pane under the mouse, and where in it. */
function placeOf(e) {
  const box = mirror.getBoundingClientRect();
  const [x, y] = [(1000 * (e.clientX - box.left)) / box.width, (1000 * (e.clientY - box.top)) / box.height];
  const pane = state?.panes.find(({ cell }) => cell && x >= cell[0] && x < cell[0] + cell[2] && y >= cell[1] && y < cell[1] + cell[3]);
  return pane && { id: pane.id, at: [(x - pane.cell[0]) / pane.cell[2], (y - pane.cell[1]) / pane.cell[3]] };
}
let held = null;
mirror.onpointerdown = (e) => { held = { x: e.clientX, y: e.clientY, moved: 0 }; };
mirror.onpointermove = (e) => {
  if (!held || e.pointerType === 'mouse') return;
  const dy = e.clientY - held.y;
  held.moved += Math.abs(dy);
  held.y = e.clientY;
  if (held.moved > 8) scrollAt(e, dy / 60);
};
mirror.onpointerup = (e) => {
  const place = held && held.moved <= 8 && placeOf(e);
  held = null;
  if (!place) return;
  if (place.id === chosen) send({ do: 'tap', ...place });
  else choose(place.id); // the first click only chooses the pane, so it cannot press something by accident
};
mirror.onpointercancel = () => { held = null; };

let turned = 0;
async function scrollAt(e, steps) {
  const place = placeOf(e);
  const isBusy = turned !== 0;
  turned += steps;
  if (!place || isBusy) return;
  await new Promise((resolve) => { setTimeout(resolve, 80); }); // a wheel turns in many small steps
  const y = turned;
  turned = 0;
  send({ do: 'scroll', y, ...place });
}
mirror.addEventListener('wheel', (e) => {
  e.preventDefault();
  scrollAt(e, -e.deltaY / (e.deltaMode ? 3 : 100));
}, { passive: false });
mirror.onkeydown = (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.key === 'Tab') return; // Tab leaves the picture
  if (e.key.length === 1) run('type', { text: e.key });
  else if (/^(Enter|Backspace|Delete|Arrow\w+)$/.test(e.key)) run('press', { key: e.key });
  else return;
  e.preventDefault();
};
mirror.onpaste = (e) => run('type', { text: e.clipboardData.getData('text') });
for (const button of document.querySelectorAll('[data-live]')) {
  button.onclick = () => {
    button.closest('dialog')?.close();
    showLive(!isLive);
  };
}

if (key) follow();
else {
  status.textContent = 'Not connected';
  askForCode();
}
showLive(false);
