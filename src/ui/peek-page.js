/* global drawPeek */
browser.onState((state) => {
  document.documentElement.classList.toggle('work', state.mode === 'work');
  if (state.peek) drawPeek(document.getElementById('peek'), state.peek, (id) => browser.run('select', id));
});
