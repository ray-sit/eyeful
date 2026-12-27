/* exported drawBadge */
/** Shows the number of the pane you switched to for a moment, like a TV does with a channel. Returns the fading. */
function drawBadge(badge, { number, title }) {
  const parts = [['number', number], ['title', title]].map(([className, textContent]) => (
    Object.assign(document.createElement('span'), { className, textContent })
  ));
  badge.replaceChildren(...parts);
  for (const animation of badge.getAnimations()) animation.cancel(); // you switched again quickly
  const end = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0;
  return badge.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: end }], { duration: 1600, fill: 'forwards' });
}
