/* exported wireLayoutMenu */
/** The menu with the layouts that are not in the top bar. Returns a function that starts it, with the layout in use. */
function wireLayoutMenu(menu, { choose, close }) {
  const rows = [...menu.querySelectorAll('[data-layout]')];
  for (const row of rows) row.onclick = () => choose(row.dataset.layout);
  menu.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey) return;
    const at = rows.indexOf(document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (next !== undefined) rows.at(next % rows.length).focus();
    else if (e.key === 'Escape' || e.key === 'Tab') close();
    else return;
    e.preventDefault();
    e.stopPropagation(); // Esc would leave full screen too
  };
  return (layout) => {
    for (const row of rows) row.setAttribute('aria-checked', row.dataset.layout === layout);
    (rows.find((row) => row.dataset.layout === layout) ?? rows[0]).focus();
  };
}
