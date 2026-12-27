// Fills a thin view on the edge between two panes.
const { body } = document;
let isDown = false;
body.title = 'Drag to resize. Double-click to reset.';
browser.onState((state) => document.documentElement.classList.toggle('work', state.mode === 'work'));
window.onresize = () => body.classList.toggle('x', innerWidth < innerHeight);
window.onresize();
const at = (e) => ({ x: e.screenX, y: e.screenY }); // this view moves along, so not clientX
body.onpointerdown = (e) => {
  if (e.button !== 0) return;
  isDown = true;
  body.setPointerCapture(e.pointerId);
  browser.run('grip', null, at(e));
};
body.onpointermove = (e) => { if (isDown) browser.run('grip', null, at(e)); };
body.onlostpointercapture = () => {
  isDown = false;
  browser.run('grip', null);
};
body.ondblclick = () => browser.run('resetGrip', null);
