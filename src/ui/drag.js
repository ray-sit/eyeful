/* exported wireDrag */
/** Makes an element draggable over the pages. Calls move(x, y) and drop() or cancel(), or click() if it did not move. */
function wireDrag(handle, { move, drop, cancel, click }) {
  let from = null;
  let dragged = false;
  function end() {
    from = null;
    document.body.classList.remove('dragging');
  }
  handle.onpointerdown = (e) => {
    if (e.button !== 0) return;
    handle.setPointerCapture(e.pointerId); // the pages would swallow the mouse
    from = { x: e.clientX, y: e.clientY };
    dragged = false;
    document.body.classList.add('dragging'); // right away, for a quick flick onto a page
  };
  handle.onpointermove = (e) => {
    if (!from) return;
    dragged ||= Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5;
    if (dragged) move(e.clientX, e.clientY);
  };
  handle.onpointerup = () => {
    if (!from) return;
    end();
    if (dragged) drop();
    else click();
  };
  handle.onlostpointercapture = () => {
    if (!from) return;
    end();
    cancel();
  };
}
