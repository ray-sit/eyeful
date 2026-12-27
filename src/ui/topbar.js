/* global drawMore */
const byId = (id) => document.getElementById(id);
const layoutButtons = document.querySelectorAll('[data-layout]');

for (const id of ['add', 'muteAll', 'watch', 'previous', 'next', 'single', 'settings', 'help', 'groups', 'undo', 'panel']) byId(id).onclick = () => browser.run(id);
for (const button of layoutButtons) {
  button.onclick = () => browser.run('layout', null, button.dataset.layout);
}

const more = byId('more');
more.onclick = () => browser.run('layoutMenu', null, more.getBoundingClientRect().left);
more.onkeydown = (e) => { if (e.key === 'ArrowDown') more.click(); };

for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => browser.run('mode', null, button.dataset.mode);
}

/** One chip per pane: its number goes to it, and shows whether you can hear it. */
function drawChips(state) {
  const chips = byId('chips');
  while (chips.children.length > state.panes.length) chips.lastChild.remove();
  while (chips.children.length < state.panes.length) {
    chips.append(Object.assign(document.createElement('button'), { className: 'chip' }));
  }
  state.panes.forEach((pane, i) => {
    const chip = chips.children[i];
    const active = pane.id === state.activeId;
    chip.onclick = () => browser.run('select', pane.id);
    chip.oncontextmenu = () => browser.run('mute', pane.id);
    chip.textContent = i + 1;
    chip.title = `Go to pane ${i + 1}${i < 9 ? ` (Alt+${i + 1})` : ''}: ${pane.title || pane.url}\nRight-click to ${pane.muted ? 'hear it' : 'mute it'}`;
    chip.setAttribute('aria-label', `Pane ${i + 1}: ${pane.title || pane.url}${pane.muted ? '' : ', sound on'}`);
    if (active && !chip.classList.contains('on')) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    chip.classList.toggle('on', active);
    chip.classList.toggle('audible', !pane.muted);
    chip.setAttribute('aria-pressed', active);
  });
}

/** Buttons lose their text if the user prefers that, or in steps as far as it does not fit. */
let iconsOnly = false;
function drawLabels() {
  const steps = ['fewer-labels', 'no-layout-labels', 'icons-only'];
  document.body.classList.remove(...steps);
  if (iconsOnly) document.body.classList.add('icons-only');
  const isCrowded = () => [document.querySelector('.topbar'), byId('chips')].some((el) => el.scrollWidth > el.clientWidth);
  while (steps.length && isCrowded()) document.body.classList.add(steps.shift());
}
window.onresize = drawLabels;

browser.onState((state) => {
  document.documentElement.classList.toggle('work', state.mode === 'work');
  iconsOnly = state.iconsOnly;
  drawChips(state);
  document.querySelector('.panes').hidden = state.panes.length === 0;
  for (const id of ['previous', 'next']) {
    byId(id).hidden = !state.onlyActive;
    byId(id).disabled = state.panes.length < 2;
  }
  byId('single').disabled = state.panes.length === 0;
  byId('single').classList.toggle('on', state.onlyActive);
  byId('single').setAttribute('aria-pressed', state.onlyActive);
  byId('panel').hidden = !(state.layout === 'focus' && !state.onlyActive && state.panes.length > 1);
  byId('panel').dataset.side = state.side;
  byId('panel').querySelector('.label').textContent = 'Move small panes';
  byId('panel').title = `The small panes are ${{ right: 'on the right', left: 'on the left', top: 'at the top', bottom: 'at the bottom' }[state.side]}. Click to move them.`;
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.classList.toggle('on', button.dataset.mode === state.mode);
    button.setAttribute('aria-pressed', button.dataset.mode === state.mode);
  }
  for (const button of layoutButtons) {
    const on = !state.onlyActive && button.dataset.layout === state.layout;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  drawMore(more, state.onlyActive ? null : state.layout);
  more.setAttribute('aria-expanded', state.menuOpen);
  const hint = state.hintArrange ? 'Drag a pane’s number to an edge of another pane' : '';
  if (byId('hint').textContent !== hint) byId('hint').textContent = hint;
  byId('undo').hidden = !state.offerUndo;
  byId('undo').title = state.offerUndo === 'pane' ? 'Open the closed pane again' : 'Go back to the panes from before';
  byId('add').disabled = state.full;
  byId('muteAll').disabled = state.panes.length === 0;
  const muteAll = state.panes.some((p) => !p.muted) ? 'Mute all' : 'Unmute all';
  byId('muteAll').querySelector('.label').textContent = muteAll;
  byId('muteAll').querySelector('.icon').textContent = muteAll === 'Mute all' ? '\uE74F' : '\uE767';
  byId('muteAll').title = muteAll;
  byId('watch').querySelector('.label').textContent = state.watching ? 'Exit full screen' : 'Full screen';
  byId('watch').title = state.watching ? 'Exit full screen (F11 or Esc)' : 'Fill the screen with the panes (F11)';
  drawLabels(); // last, when everything has its final width
});
