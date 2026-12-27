/* global wireDividers, wireDrag, wirePanel, wireSuggestions */
const template = document.getElementById('header');
const headers = new Map(); // pane id -> header element

const drawDividers = wireDividers(({ key, index }, position) => browser.run('resize', null, { key, index, position }));
const drawPanel = wirePanel((step) => browser.run('turnPanel', null, step));

let suggestingId = null;
let closing = null;
// The list is a view of its own, as this page is below the websites.
const suggestions = wireSuggestions({
  find: browser.suggest,
  draw(items, input) {
    const { x, y, width, height } = input.getBoundingClientRect();
    browser.run('suggestions', suggestingId, { items, box: { x, y, width, height } });
  },
  mark: (index) => browser.run('mark', suggestingId, index),
});

function createHeader(id) {
  const el = template.content.firstElementChild.cloneNode(true);
  const input = el.querySelector('input');
  for (const button of el.querySelectorAll('[data-run]')) {
    button.onclick = () => browser.run(button.dataset.run, id);
  }
  wireDrag(el.querySelector('.number'), {
    move: (x, y) => browser.run('dragTo', id, { x, y }),
    drop: () => browser.run('endDrag', id, true),
    cancel: () => browser.run('endDrag', id, false),
    click: () => browser.run('select', id),
  });
  // The page title is shown until you go to edit the address.
  input.onfocus = () => {
    input.value = input.dataset.url ?? '';
    input.select();
    clearTimeout(closing);
    suggestingId = id;
    suggestions.open(input);
    browser.run('editing', id, true);
    browser.run('activate', id); // shortcuts act on the pane whose address you are in
  };
  input.oninput = (e) => suggestions.type(e);
  input.onblur = () => {
    closing = setTimeout(suggestions.close, 200); // a click on the list takes the focus too
    input.value = input.dataset.shown ?? '';
    browser.run('editing', id, false);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      const text = suggestions.chosen() ?? input.value;
      input.blur();
      browser.run('go', id, text);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!e.altKey && suggestions.step(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
    } else if (e.key === 'Escape') {
      input.blur();
    }
  };
  document.body.append(el);
  headers.set(id, el);
  return el;
}

function update(el, pane, index, state) {
  const { x, width } = pane.cell ?? { x: 0, width: 0 }; // it has not been shown yet
  Object.assign(el.style, { left: `${x}px`, top: `${pane.headerY}px`, width: `${width}px` });
  el.classList.toggle('active', pane.id === state.activeId);
  el.classList.toggle('failed', Boolean(pane.error));

  el.querySelector('.number').textContent = index + 1;

  const input = el.querySelector('input');
  input.dataset.url = pane.url;
  input.dataset.shown = pane.error ?? (pane.title || pane.url);
  input.title = pane.url;
  if (document.activeElement !== input || !document.hasFocus()) input.value = input.dataset.shown; // don't clobber typing

  const button = (name) => el.querySelector(`[data-run=${name}]`);
  button('back').disabled = !pane.canGoBack;
  button('forward').disabled = !pane.canGoForward;
  const { blocked } = pane;
  button('openBlocked').hidden = !blocked;
  if (blocked) {
    button('openBlocked').textContent = `${blocked.count} blocked`;
    button('openBlocked').disabled = !blocked.url;
    button('openBlocked').title = blocked.url
      ? `Pop-up blocked. Click to open it in a new pane: ${blocked.url}`
      : 'Pop-up blocked';
  }
  button('mute').textContent = pane.muted ? '\uE74F' : '\uE767';
  const follows = state.soundId !== null; // sound goes with the pane being watched
  button('mute').title = `${!pane.muted ? 'Mute' : follows && pane.id !== state.soundId ? 'Hear this pane too' : 'Unmute'} (Alt+M)`;
  button('mute').setAttribute('aria-label', pane.muted ? 'Unmute' : 'Mute');
  button('mute').classList.toggle('audible', !pane.muted);
  const alone = !pane.muted && state.panes.length > 1 && state.panes.every((p) => p === pane || p.muted);
  button('solo').title = `${!alone ? 'Hear only this pane' : state.canBringBack ? 'Bring back the other sound' : 'Hear all panes'}${index < 9 ? ` (Alt+Shift+${index + 1})` : ''}`;
  button('save').textContent = pane.saved ? '\uE735' : '\uE734';
  button('save').title = `${pane.saved ? 'Remove from saved sites' : 'Save this site'} (Ctrl+D)`;
  button('save').setAttribute('aria-pressed', pane.saved);
  const enlarged = !state.onlyActive && state.layout === 'focus' && pane.id === state.largeId;
  button('enlarge').title = enlarged ? 'Back to the previous layout' : 'Make this pane large';
  button('sync').hidden = !state.syncing;
  button('sync').title = pane.synced ? 'This pane scrolls with the others. Click to leave it out.' : 'Scroll this pane with the others';
  for (const [name, on] of [['solo', alone], ['enlarge', enlarged], ['sync', pane.synced]]) {
    button(name).classList.toggle('on', on);
    button(name).setAttribute('aria-pressed', on);
  }
  button('solo').classList.toggle('audible', alone);
  button('solo').hidden = follows || state.mode === 'work';
}

/** Without panes, offers a new one or a saved group. */
const empty = document.getElementById('empty');
empty.querySelector('.primary').onclick = () => browser.run('add');
function drawEmpty(state) {
  empty.hidden = state.panes.length > 0;
  empty.querySelector('.or').hidden = state.groups.length === 0;
  empty.querySelector('.empty-groups').replaceChildren(...state.groups.map((name) => {
    const button = document.createElement('button');
    button.className = 'neutral';
    button.textContent = name;
    button.onclick = () => browser.run('openGroup', null, name);
    return button;
  }));
}

browser.onState((state) => {
  document.documentElement.classList.toggle('work', state.mode === 'work');
  const open = new Set(state.panes.map((p) => p.id));
  for (const [id, el] of headers) {
    if (open.has(id)) continue;
    el.remove();
    headers.delete(id);
  }
  state.panes.forEach((pane, i) => {
    const el = headers.get(pane.id) ?? createHeader(pane.id);
    el.hidden = !pane.shown || !pane.headerShown;
    update(el, pane, i, state);
  });
  drawDividers(state.dividers);
  drawPanel(state.panel?.hidden ? null : state.panel);
  drawEmpty(state);
});

browser.onFocusAddress((id) => headers.get(id)?.querySelector('input').focus());
