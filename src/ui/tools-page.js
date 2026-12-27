/* global wireTools */
let size = '';
/** The app gives the panel exactly the room it needs. */
function reportSize() {
  const { offsetWidth: width, offsetHeight: height } = panel;
  if (size === `${width}x${height}`) return;
  size = `${width}x${height}`;
  browser.run('toolsSize', null, { width, height });
}

const { panel, draw } = wireTools({
  sync: () => browser.run('syncScroll'),
  zoom: (step) => browser.run('zoom', null, step),
  small(on) {
    reportSize(); // the menu may just have closed
    browser.run('toolsSmall', null, on);
  },
  move: (x, y) => browser.run('toolsMove', null, { x, y }),
  resized: reportSize,
  async capture(which) {
    const result = await browser.capture(which);
    if (result.error) throw new Error(result.error);
    return result;
  },
  async deliver(action, blob, name) {
    const error = await browser.deliver(action, new Uint8Array(await blob.arrayBuffer()), name);
    if (error) throw new Error(error);
  },
});

browser.onState((state) => {
  document.documentElement.classList.toggle('work', state.mode === 'work');
  draw(state.tools);
  reportSize(); // while it has no room yet, nothing else would
});
