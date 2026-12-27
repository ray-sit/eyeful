/* global wireDividers, wirePanel */
const template = document.getElementById('header');
const headers = new Map(); // pane id -> header element

const drawDividers = wireDividers(({ key, index }, position) => browser.run('resize', null, { key, index, position }));
const drawPanel = wirePanel((step) => browser.run('turnPanel', null, step));

function createHeader(id) {
  const el = template.content.firstElementChild.cloneNode(true);
  const input = el.querySelector('input');
  for (const button of el.querySelectorAll('[data-run]')) {
    button.onclick = () => browser.run(button.dataset.run, id);
  }
  // The page title is shown until you go to edit the address.
  input.onfocus = () => {
    input.value = input.dataset.url ?? '';
    input.select();
    browser.run('editing', id, true);
    browser.run('activate', id); // shortcuts act on the pane whose address you are in
  };
  input.onblur = () => {
    input.value = input.dataset.shown ?? '';
    browser.run('editing', id, false);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      browser.run('go', id, input.value);
      input.blur();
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
  if (document.activeElement !== input) input.value = input.dataset.shown; // don't clobber typing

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
  button('mute').title = `${pane.muted ? 'Unmute' : 'Mute'} (Alt+M)`;
  button('mute').setAttribute('aria-label', pane.muted ? 'Unmute' : 'Mute');
  button('mute').classList.toggle('audible', !pane.muted);
  const alone = !pane.muted && state.panes.length > 1 && state.panes.every((p) => p === pane || p.muted);
  button('solo').title = `${alone ? 'Bring back the other sound' : 'Hear only this pane'}${index < 9 ? ` (Alt+Shift+${index + 1})` : ''}`;
  const enlarged = !state.onlyActive && state.layout === 'focus' && pane.id === state.largeId;
  for (const [name, on] of [['solo', alone], ['enlarge', enlarged]]) {
    button(name).classList.toggle('on', on);
    button(name).setAttribute('aria-pressed', on);
  }
  button('solo').classList.toggle('audible', alone);
  const follows = state.soundId !== null; // sound goes with the pane being watched
  button('solo').hidden = follows || state.mode === 'work';
  button('mute').disabled = follows && pane.id !== state.soundId;
  if (button('mute').disabled) button('mute').title = 'Sound follows the pane you are watching in this view';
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
    el.hidden = !pane.shown || (state.watching && pane.id !== state.revealedId);
    update(el, pane, i, state);
  });
  drawDividers(state.dividers);
  drawPanel(state.panel?.hidden ? null : state.panel);
  document.getElementById('empty').hidden = state.panes.length > 0;
});

browser.onFocusAddress((id) => headers.get(id)?.querySelector('input').focus());
