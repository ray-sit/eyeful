/* global drawRows */
const list = document.getElementById('list');
let paneId = null;

browser.onState((state) => document.documentElement.classList.toggle('work', state.mode === 'work'));
browser.onSuggestions((id, items) => {
  paneId = id;
  drawRows(list, items);
  list.scrollTop = 0;
});
browser.onMarked((index) => {
  [...list.children].forEach((row, i) => row.setAttribute('aria-selected', i === index));
  list.children[index]?.scrollIntoView({ block: 'nearest' });
});
// Right away: pressing the mouse here takes the focus from the address box, and that closes the list.
list.onpointerdown = (e) => {
  const row = e.target.closest('.suggestion');
  if (row && e.button === 0) browser.run('pick', paneId, row.title);
};
