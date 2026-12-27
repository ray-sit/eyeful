// Runs beside the page in each pane, out of its reach, to keep panes scrolled to the same place.
const { ipcRenderer } = require('electron');

/** Reports how far down the page the user scrolls, from 0 to 1, and moves it to where another pane is. */
function syncScrolling(report) {
  let on = false;
  let placed = null; // where another pane put this page, so that is not reported back
  let drivenAt = 0; // only the user's scrolling counts, not a page that moves by itself
  let inner = null; // some pages scroll a box instead of the page
  let frame = 0;
  const room = (el) => el.scrollHeight - el.clientHeight;
  const style = (el) => getComputedStyle(el).overflowY;

  function scroller() {
    const root = document.scrollingElement;
    if (root && room(root) > 1 && ![root, document.body].some((el) => el && style(el) === 'hidden')) return root;
    if (inner?.isConnected && room(inner) > 1) return inner;
    inner = null;
    let largest = (innerWidth * innerHeight) / 4;
    for (const el of document.querySelectorAll('body, body *')) {
      const size = el.clientWidth * el.clientHeight;
      if (size <= largest || room(el) <= 1 || !/auto|scroll/.test(style(el))) continue;
      largest = size;
      inner = el;
    }
    return inner;
  }

  for (const type of ['wheel', 'keydown', 'pointerdown', 'pointermove']) {
    window.addEventListener(type, (e) => { if (e.isTrusted) drivenAt = Date.now(); }, { capture: true, passive: true });
  }
  window.addEventListener('scroll', (e) => {
    if (!on || Date.now() - drivenAt > 3000) return;
    const el = scroller();
    if (!el || (e.target === document ? document.scrollingElement : e.target) !== el) return;
    if (placed !== null && Math.abs(el.scrollTop - placed) < 2) return;
    placed = null;
    drivenAt = Date.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => report(el.scrollTop / Math.max(1, room(el))));
  }, { capture: true, passive: true });

  return {
    set(value) { on = value; },
    to(position) {
      const el = scroller();
      if (!on || !el) return;
      el.scrollTo({ top: position * room(el), behavior: 'instant' });
      placed = el.scrollTop;
    },
  };
}

const scrolling = syncScrolling((position) => ipcRenderer.send('scrolled', position));
ipcRenderer.on('sync-scrolling', (_e, on) => scrolling.set(on));
ipcRenderer.on('scroll-to', (_e, position) => scrolling.to(position));
