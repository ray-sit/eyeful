// The remote control: draws what the TV reports, and sends it commands.
import { toUrl } from './address.js';

const byId = (id) => document.getElementById(id);
const status = byId('status');
let key = readKey();
let state = null;
let chosen = 0; // the pane whose buttons are shown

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
  byId('pair').hidden = false;
  document.querySelector('main').hidden = true;
}
byId('pair').onsubmit = async (e) => {
  e.preventDefault();
  status.textContent = 'Connecting…';
  status.classList.remove('bad');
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
  status.classList.add('bad');
}

/** Waits for news from the TV, again and again. */
async function follow() {
  while (key) {
    try {
      state = await (await ask(`/api/state?since=${state?.version ?? -1}`)).json();
      status.textContent = 'Connected';
      status.classList.remove('bad');
      draw();
    } catch (error) {
      say(error);
      state = null; // the TV counts from the start if it was opened again
      await new Promise((resolve) => { setTimeout(resolve, 2000); });
    }
  }
}

const nameOf = (pane) => pane.title || new URL(pane.url).hostname;

function draw() {
  document.querySelector('main').hidden = false;
  if (!state.panes.some((pane) => pane.id === chosen)) chosen = state.active;
  drawTv();
  for (const button of document.querySelectorAll('[data-layout]')) {
    const on = button.dataset.layout === state.layout;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  byId('add').querySelector('button').disabled = state.panes.length >= state.max;
  const pane = state.panes.find(({ id }) => id === chosen);
  byId('pane').hidden = !pane;
  if (!pane) return;
  const at = state.panes.indexOf(pane);
  byId('name').textContent = `${at + 1}  ${nameOf(pane)}`;
  byId('video').textContent = describe(pane.video);
  byId('ask').hidden = !pane.asks;
  byId('ask-site').textContent = pane.asks ? new URL(pane.asks).hostname : '';
  document.querySelector('[data-do=mute]').textContent = pane.muted ? 'Turn sound on' : 'Mute';
  document.querySelector('[data-do=fill]').classList.toggle('on', pane.filled);
  document.querySelector('[data-move="-1"]').disabled = at === 0;
  document.querySelector('[data-move="1"]').disabled = at === state.panes.length - 1;
  const address = byId('open').querySelector('input');
  if (document.activeElement !== address) address.value = pane.url;
}

function describe(video) {
  if (!video) return 'No video playing';
  const size = video.height ? `${video.height}p` : 'Video';
  if (video.paused) return `${size}, paused`;
  if (video.waiting) return `${size}, loading`;
  return `${size}, ${video.late > 5 ? `stutters: ${video.late}% of frames late` : 'smooth'}`;
}

function drawTv() {
  const tv = byId('tv');
  const hadFocus = tv.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  tv.replaceChildren();
  if (!state.panes.length) {
    const none = document.createElement('p');
    none.className = 'none';
    none.textContent = 'Nothing on the TV yet. Add an address or a search below.';
    tv.append(none);
  }
  // In Single the others are behind the one in view, so here they get a row at the bottom.
  const hidden = state.panes.filter((pane) => !pane.cell);
  state.panes.forEach((pane, i) => {
    const button = document.createElement('button');
    const [x, y, width, height] = pane.cell ?? [(1000 / hidden.length) * hidden.indexOf(pane), 760, 1000 / hidden.length, 240];
    const room = pane.cell && hidden.length ? 0.76 : 1;
    Object.assign(button.style, { left: `${x / 10}%`, top: `${(y * room) / 10}%`, width: `${width / 10}%`, height: `${(height * room) / 10}%` });
    button.dataset.id = pane.id;
    button.classList.toggle('on', pane.id === chosen);
    button.classList.toggle('heard', !pane.muted);
    button.setAttribute('aria-label', `Pane ${i + 1}, ${nameOf(pane)}${pane.muted ? '' : ', has sound'}`);
    const [number, title] = [document.createElement('b'), document.createElement('span')];
    number.textContent = i + 1;
    title.textContent = pane.asks ? 'Has a question' : nameOf(pane);
    button.append(number, title);
    button.onclick = () => {
      chosen = pane.id;
      draw();
      send({ do: 'watch', id: pane.id });
    };
    tv.append(button);
    if (hadFocus === String(pane.id)) button.focus();
  });
}

for (const button of document.querySelectorAll('[data-layout]')) button.onclick = () => send({ do: 'layout', value: button.dataset.layout });
for (const button of document.querySelectorAll('[data-do]')) button.onclick = () => run(button.dataset.do);
for (const button of document.querySelectorAll('[data-move]')) {
  button.onclick = () => run('move', { to: state.panes.findIndex((pane) => pane.id === chosen) + Number(button.dataset.move) });
}
byId('add').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const url = toUrl(input.value);
  if (!url) return;
  chosen = 0; // the new one becomes the active one
  send({ do: 'add', url });
  input.value = '';
  input.blur();
};
byId('open').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const url = toUrl(input.value);
  if (url) run('open', { url });
  input.blur();
};
byId('type').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  if (input.value) run('type', { text: input.value });
  input.value = '';
};
for (const button of document.querySelectorAll('[data-press]')) button.onclick = () => run('press', { key: button.dataset.press });
byId('touch').onclick = () => {
  const pad = byId('touchpad');
  pad.hidden = !pad.hidden;
  byId('touch').classList.toggle('on', !pad.hidden);
  byId('touch').setAttribute('aria-expanded', !pad.hidden);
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
  byId('live').classList.toggle('on', on);
  byId('live').setAttribute('aria-pressed', on);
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
function choose(id) {
  if (chosen === id) return;
  chosen = id;
  draw();
  send({ do: 'select', id });
}
let press = null;
mirror.onpointerdown = (e) => { press = { x: e.clientX, y: e.clientY, moved: 0 }; };
mirror.onpointermove = (e) => {
  if (!press || e.pointerType === 'mouse') return;
  const dy = e.clientY - press.y;
  press.moved += Math.abs(dy);
  press.y = e.clientY;
  if (press.moved > 8) scrollAt(e, dy / 60);
};
mirror.onpointerup = (e) => {
  const place = press && press.moved <= 8 && placeOf(e);
  press = null;
  if (!place) return;
  choose(place.id);
  send({ do: 'tap', ...place });
};
mirror.onpointercancel = () => { press = null; };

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
byId('live').onclick = () => showLive(!isLive);

if (key) follow();
else {
  status.textContent = 'Not connected';
  askForCode();
}
if (matchMedia('(min-width: 900px)').matches) showLive(true);
