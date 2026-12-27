/* exported wireDividers */
/**
 * Draws the bars between panes that the user can drag. `move(divider, position)` is called while one
 * is dragged, and without a position to go back to the usual size. Returns a function that redraws them.
 */
function wireDividers(move) {
  const bars = new Map(); // key and index -> element
  const STEP = 20; // pixels for an arrow key

  function create() {
    const bar = document.createElement('div');
    bar.tabIndex = 0;
    bar.title = 'Drag to resize. Double-click to reset.';
    bar.setAttribute('role', 'separator');
    bar.setAttribute('aria-label', 'Resize panes');
    const at = (divider) => divider.edges[divider.index];
    let offset = null; // from the mouse to the edge, while dragging
    const mouse = (e) => (bar.divider.axis === 'x' ? e.clientX : e.clientY);
    bar.onpointerdown = (e) => {
      if (e.button !== 0) return;
      bar.setPointerCapture(e.pointerId); // the pages would swallow the mouse
      offset = at(bar.divider) - mouse(e);
      document.body.classList.add('dragging');
    };
    bar.onpointermove = (e) => {
      if (offset !== null) move(bar.divider, mouse(e) + offset);
    };
    bar.onlostpointercapture = () => {
      offset = null;
      document.body.classList.remove('dragging');
    };
    bar.ondblclick = () => move(bar.divider);
    bar.onkeydown = (e) => {
      const by = { x: { ArrowLeft: -STEP, ArrowRight: STEP }, y: { ArrowUp: -STEP, ArrowDown: STEP } }[bar.divider.axis][e.key];
      if (!by || e.altKey || e.ctrlKey) return;
      e.preventDefault();
      move(bar.divider, at(bar.divider) + by);
    };
    document.body.append(bar);
    return bar;
  }

  return (dividers) => {
    const unused = new Set(bars.keys());
    for (const divider of dividers) {
      const id = `${divider.key}/${divider.index}`;
      unused.delete(id);
      if (!bars.has(id)) bars.set(id, create());
      const bar = bars.get(id);
      bar.divider = divider;
      bar.className = `divider ${divider.axis}`;
      bar.setAttribute('aria-orientation', divider.axis === 'x' ? 'vertical' : 'horizontal');
      const { edges, index } = divider;
      bar.setAttribute('aria-valuenow', Math.round((100 * (edges[index] - edges[0])) / (edges.at(-1) - edges[0])));
      for (const side of ['width', 'height']) bar.style[side] = `${divider[side]}px`;
      bar.style.left = `${divider.x}px`;
      bar.style.top = `${divider.y}px`;
    }
    for (const id of unused) {
      bars.get(id).remove();
      bars.delete(id);
    }
  };
}
