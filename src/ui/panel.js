/* exported wirePanel */
/**
 * Draws the page buttons at the end of the panel in the Focus view when it has more panes than fit.
 * `turn(step)` is called to go to another page. Returns a function that redraws them, or hides them
 * without a panel.
 */
function wirePanel(turn) {
  const pager = document.createElement('div');
  const count = document.createElement('span');
  pager.className = 'pager';
  pager.hidden = true;
  const [back, on] = [['Previous', 'Up', -1], ['Next', 'Down', 1]].map(([name, key, step]) => {
    const button = document.createElement('button');
    button.className = 'icon';
    button.title = `${name} page of panes (Alt+Page ${key})`;
    button.setAttribute('aria-label', `${name} page of panes`);
    button.onclick = () => turn(step);
    return button;
  });
  pager.append(back, count, on);
  document.body.append(pager);

  let turnedAt = 0;
  pager.addEventListener('wheel', (e) => {
    if (!e.deltaY || Date.now() - turnedAt < 250) return; // one page for each flick of the wheel
    turnedAt = Date.now();
    turn(Math.sign(e.deltaY));
  }, { passive: true });

  return (panel) => {
    pager.hidden = !panel;
    if (!panel) return;
    const across = panel.axis === 'x';
    for (const side of ['x', 'y', 'width', 'height']) {
      pager.style[{ x: 'left', y: 'top' }[side] ?? side] = `${panel[side]}px`;
    }
    pager.classList.toggle('across', across);
    back.textContent = across ? '\uE76B' : '\uE70E';
    on.textContent = across ? '\uE76C' : '\uE70D';
    back.disabled = panel.page === 0;
    on.disabled = panel.page === panel.pages - 1;
    count.textContent = `${panel.page + 1} / ${panel.pages}`;
    count.setAttribute('aria-label', `Page ${panel.page + 1} of ${panel.pages}`);
  };
}
