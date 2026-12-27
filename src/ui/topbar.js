const byId = (id) => document.getElementById(id);
const layoutButtons = document.querySelectorAll('[data-layout]');

for (const id of ['add', 'muteAll', 'watch', 'previous', 'next', 'single', 'pauseHidden', 'settings', 'help', 'groups', 'undoGroup', 'syncScroll', 'panel']) byId(id).onclick = () => browser.run(id);
for (const button of layoutButtons) {
  button.onclick = () => browser.run('layout', null, button.dataset.layout);
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => browser.run('mode', null, button.dataset.mode);
}

/** One chip per pane: its number switches to it, its speaker mutes it. */
function createChip() {
  const chip = document.createElement('div');
  chip.className = 'chip';
  const number = document.createElement('button');
  const mute = document.createElement('button');
  mute.className = 'icon';
  number.onclick = () => browser.run('select', Number(chip.dataset.id));
  mute.onclick = () => browser.run('mute', Number(chip.dataset.id));
  chip.append(number, mute);
  return chip;
}

function drawChips(state) {
  const chips = byId('chips');
  while (chips.children.length > state.panes.length) chips.lastChild.remove();
  while (chips.children.length < state.panes.length) chips.append(createChip());
  state.panes.forEach((pane, i) => {
    const chip = chips.children[i];
    const [number, mute] = chip.children;
    chip.dataset.id = pane.id;
    number.textContent = i + 1;
    number.title = `Go to pane ${i + 1}${i < 9 ? ` (Alt+${i + 1})` : ''}: ${pane.title || pane.url}`;
    number.setAttribute('aria-label', `Pane ${i + 1}: ${pane.title || pane.url}`);
    if (pane.id === state.activeId && !number.classList.contains('on')) {
      chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    number.classList.toggle('on', pane.id === state.activeId);
    number.setAttribute('aria-pressed', pane.id === state.activeId);
    mute.textContent = pane.muted ? '\uE74F' : '\uE767';
    mute.title = `${pane.muted ? 'Unmute' : 'Mute'} pane ${i + 1}`;
    mute.setAttribute('aria-label', mute.title);
    mute.hidden = state.mode === 'work';
    mute.disabled = state.soundId !== null && pane.id !== state.soundId;
    if (mute.disabled) mute.title = 'Sound follows the pane you are watching in this view';
    mute.classList.toggle('muted', pane.muted);
    mute.classList.toggle('audible', !pane.muted);
  });
}

/** Buttons lose their text if the user prefers that, or if it does not fit. */
let iconsOnly = false;
function drawLabels() {
  document.body.classList.toggle('icons-only', iconsOnly);
  const crowded = [document.querySelector('.topbar'), byId('chips')].some((el) => el.scrollWidth > el.clientWidth);
  if (crowded) document.body.classList.add('icons-only');
}
window.onresize = drawLabels;

browser.onState((state) => {
  document.documentElement.classList.toggle('work', state.mode === 'work');
  iconsOnly = state.iconsOnly;
  drawChips(state);
  for (const id of ['previous', 'next']) byId(id).disabled = state.panes.length < 2;
  byId('single').disabled = state.panes.length === 0;
  for (const [id, on] of [['single', state.onlyActive], ['pauseHidden', state.pauseHidden], ['syncScroll', state.syncScroll]]) {
    byId(id).classList.toggle('on', on);
    byId(id).setAttribute('aria-pressed', on);
  }
  byId('panel').hidden = !(state.layout === 'focus' && !state.onlyActive && state.panes.length > 1);
  byId('panel').dataset.side = state.side;
  byId('panel').querySelector('.label').textContent = `Panel: ${state.side}`;
  byId('panel').title = `The other panes are ${{ right: 'on the right', left: 'on the left', top: 'at the top', bottom: 'at the bottom' }[state.side]}. Click to move them.`;
  byId('syncScroll').hidden = state.mode !== 'work';
  byId('pauseHidden').hidden = !(state.onlyActive || state.panel) || state.mode === 'work';
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.classList.toggle('on', button.dataset.mode === state.mode);
    button.setAttribute('aria-pressed', button.dataset.mode === state.mode);
  }
  for (const button of layoutButtons) {
    const on = !state.onlyActive && button.dataset.layout === state.layout;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  byId('undoGroup').hidden = !state.offerUndo;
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
