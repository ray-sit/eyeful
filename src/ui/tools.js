/* exported wireTools */
/**
 * The floating panel with the tools of the Work mode. `host` does what the app and the extension each do
 * their own way: sync(), zoom(step), small(on), move(x, y), resized(), capture(which) and
 * deliver(action, blob, name). An optional waiting() says what a picture waits for. Returns the panel and a function that redraws it.
 */
function wireTools(host) {
  const make = (tag, className, parent) => {
    const el = document.createElement(tag);
    el.className = className;
    parent.append(el);
    return el;
  };
  const button = (parent, icon, label, run) => {
    const el = make('button', icon ? 'icon' : '', parent);
    el.textContent = icon || label;
    if (icon) el.setAttribute('aria-label', label);
    el.title = label;
    el.onclick = run;
    return el;
  };

  const panel = make('div', 'tools', document.body);
  panel.setAttribute('role', 'toolbar');
  panel.setAttribute('aria-label', 'Work tools');
  panel.hidden = true;
  const status = make('div', 'tools-status', panel);
  status.setAttribute('role', 'status');
  const menu = make('div', 'tools-menu', panel);
  const row = make('div', 'tools-row', panel);
  let state = {};
  let busy = false;

  // ----- the handle: drag it to move the panel, click it to shrink the panel -----

  const handle = button(row, '\uE821', 'Work tools', () => {
    if (dragged) return;
    openMenu(false); // first, so the panel has the size it keeps
    if (!busy) say('');
    host.small(!state.small);
  });
  handle.classList.add('handle');
  let from = null;
  let dragged = false;
  handle.onpointerdown = (e) => {
    if (e.button !== 0) return;
    handle.setPointerCapture(e.pointerId); // the pages would swallow the mouse
    from = { x: e.screenX, y: e.screenY, at: state.at }; // the panel itself moves, so measure on the screen
    dragged = false;
  };
  handle.onpointermove = (e) => {
    if (!from) return;
    const [x, y] = [e.screenX - from.x, e.screenY - from.y];
    dragged ||= Math.hypot(x, y) > 4;
    if (dragged) host.move(from.at.x + x, from.at.y + y);
  };
  handle.onlostpointercapture = () => { from = null; };
  handle.onkeydown = (e) => {
    dragged = false;
    const by = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (!by || e.altKey || e.ctrlKey) return;
    e.preventDefault();
    host.move(state.at.x + by[0], state.at.y + by[1]);
  };

  // ----- tools -----

  const tools = make('div', 'tools-row', row);
  const sync = button(tools, '\uE8CB', 'Sync scrolling: scroll one pane and the others move to the same place. The chain in a pane\u2019s bar leaves it out.', () => host.sync());
  const shot = button(tools, '\uE722', 'Take a screenshot', () => openMenu(menu.hidden));
  const smaller = button(tools, '\uE71F', 'Zoom out', () => host.zoom(-1));
  const zoom = button(tools, '', '100%', () => host.zoom(0));
  const larger = button(tools, '\uE8A3', 'Zoom in', () => host.zoom(1));

  const choices = [['pane', 'copy'], ['pane', 'save'], ['all', 'copy'], ['all', 'save']].map(([which, action]) => (
    { which, action, el: button(menu, '', which, () => take(which, action)) }
  ));
  function openMenu(on) {
    menu.hidden = !on;
    shot.classList.toggle('on', on);
    shot.setAttribute('aria-expanded', on);
  }
  openMenu(false);
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    e.stopPropagation(); // it would leave full screen too
    openMenu(false);
    shot.focus();
  });

  let timer;
  function say(text, stay = false) {
    status.textContent = text;
    status.hidden = !text;
    clearTimeout(timer);
    if (text && !stay) timer = setTimeout(say, 4000, '');
  }
  say('');

  /** Puts the captured pictures together, and copies or saves the part that was asked for. */
  async function take(which, action) {
    if (busy) return;
    busy = true;
    shot.disabled = true;
    openMenu(false);
    say(host.waiting?.() ?? 'Taking the picture…', true);
    try {
      const { images, crop } = await host.capture(which);
      const pictures = await Promise.all(images.map(({ data }) => createImageBitmap(new Blob([data], { type: 'image/png' }))));
      const scale = Math.max(...pictures.map((picture, i) => picture.width / images[i].width));
      const canvas = new OffscreenCanvas(Math.round(crop.width * scale), Math.round(crop.height * scale));
      const context = canvas.getContext('2d');
      pictures.forEach((picture, i) => {
        const { x, y, width, height } = images[i];
        context.drawImage(picture, ...[x - crop.x, y - crop.y, width, height].map((value) => Math.round(value * scale)));
      });
      const now = new Date();
      const two = (value) => String(value).padStart(2, '0');
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(two).join('-');
      const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('.');
      await host.deliver(action, await canvas.convertToBlob({ type: 'image/png' }), `Eyeful ${date} ${time}.png`);
      say(action === 'copy' ? 'Copied. Paste it anywhere.' : 'Saved in your downloads.');
    } catch (err) {
      say(err.message || 'That did not work.');
    }
    busy = false;
    shot.disabled = false;
  }

  new ResizeObserver(() => host.resized()).observe(panel);

  /** state: { shown, small, sync, zoom, number, at }, where `at` is the place of the panel. */
  function draw(next) {
    state = next;
    panel.hidden = !state.shown;
    tools.hidden = state.small;
    if (state.small || !state.shown) openMenu(false);
    handle.title = `${state.small ? 'Click to show the work tools.' : 'Click to shrink the work tools.'} Drag to move them.${state.small && state.sync ? ' Scrolling is synced.' : ''}`;
    handle.classList.toggle('on', state.small && state.sync);
    handle.setAttribute('aria-label', state.small ? 'Show the work tools' : 'Shrink the work tools');
    handle.setAttribute('aria-expanded', !state.small);
    sync.classList.toggle('on', state.sync);
    sync.setAttribute('aria-pressed', state.sync);
    zoom.textContent = `${Math.round(state.zoom * 100)}%`;
    zoom.title = `Pane ${state.number} is at this size. Click for 100%.`;
    smaller.title = `Make the page in pane ${state.number} smaller`;
    larger.title = `Make the page in pane ${state.number} larger`;
    for (const { which, action, el } of choices) {
      el.textContent = `${action === 'copy' ? 'Copy' : 'Save'} ${which === 'pane' ? `pane ${state.number}` : 'all panes'}`;
      el.title = '';
    }
  }
  return { panel, draw };
}
