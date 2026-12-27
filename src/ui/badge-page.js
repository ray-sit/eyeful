/* global drawBadge */
browser.onState((state) => document.documentElement.classList.toggle('work', state.mode === 'work'));
browser.onBadge((pane) => drawBadge(document.getElementById('badge'), pane));
