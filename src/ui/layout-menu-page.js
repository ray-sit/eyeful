/* global wireLayoutMenu */
const startMenu = wireLayoutMenu(document.getElementById('layoutMenu'), {
  choose: (layout) => browser.run('layout', null, layout),
  close: () => browser.run('closeLayoutMenu'),
});
browser.onState((state) => document.documentElement.classList.toggle('work', state.mode === 'work'));
browser.onLayoutMenu(startMenu);
