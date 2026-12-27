/* exported wirePanel */
/**
 * Draws the scroll bar of the panel in the Focus view when it has more panes than fit. `scrolled(offset)`
 * is called as the user moves it. Returns a function that redraws it, or hides it without a panel.
 */
function wirePanel(scrolled) {
  const bar = document.createElement('div');
  const content = document.createElement('div');
  bar.className = 'panel-scroll';
  bar.setAttribute('aria-label', 'Scroll the other panes');
  bar.hidden = true;
  bar.append(content);
  document.body.append(bar);
  let panel = null;

  const position = () => Math.round(panel.axis === 'x' ? bar.scrollLeft : bar.scrollTop);
  bar.onscroll = () => {
    if (panel && position() !== panel.offset) scrolled(position());
  };
  // The pages keep the mouse wheel for themselves, but it also works over the panes' own bars.
  document.addEventListener('wheel', (e) => {
    const box = e.target.closest?.('.header, .panel-scroll.across')?.getBoundingClientRect();
    if (!panel || !box) return;
    const inside = panel.axis === 'x'
      ? box.top >= panel.y && box.top < panel.y + panel.height
      : box.left >= panel.x && box.left < panel.x + panel.width;
    if (inside) bar.scrollBy({ [panel.axis === 'x' ? 'left' : 'top']: e.deltaY || e.deltaX, behavior: 'instant' });
  }, { passive: true });

  return (next) => {
    panel = next;
    bar.hidden = !panel;
    if (!panel) return;
    const px = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, `${value}px`]));
    const { x, y, width, height, axis } = panel;
    bar.classList.toggle('across', axis === 'x');
    Object.assign(bar.style, px({ left: x, top: y, width, height }));
    Object.assign(content.style, px(axis === 'x' ? { width: panel.content, height: 1 } : { width: 1, height: panel.content }));
    if (position() !== panel.offset) bar.scrollTo({ [axis === 'x' ? 'left' : 'top']: panel.offset, behavior: 'instant' });
  };
}
