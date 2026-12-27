/* exported drawPeek */
/**
 * The labels of the small pictures of the panes. A click anywhere on one goes to that pane. The pane in view has a
 * plain tile in place of a picture, since a page cannot be in two places. With many panes there are only names.
 */
function drawPeek(strip, cards, choose) {
  while (strip.children.length > cards.length) strip.lastChild.remove();
  while (strip.children.length < cards.length) {
    const card = Object.assign(document.createElement('button'), { className: 'peek-card' });
    for (const className of ['number', 'title', 'icon', 'now']) card.append(Object.assign(document.createElement('span'), { className }));
    strip.append(card);
  }
  cards.forEach(({ id, number, title, isAudible, isCurrent, hasPicture, x, y, width, height }, i) => {
    const card = strip.children[i];
    const [numberPart, titlePart, soundPart] = card.children;
    Object.assign(card.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    numberPart.textContent = number;
    titlePart.textContent = title;
    soundPart.textContent = isAudible ? '\uE767' : '';
    card.lastChild.textContent = isCurrent ? 'Showing now' : '';
    card.classList.toggle('current', isCurrent);
    card.classList.toggle('name-only', !hasPicture);
    card.setAttribute('aria-current', isCurrent);
    card.title = isCurrent ? `Showing now: ${title}` : `Go to pane ${number}: ${title}`;
    card.onclick = () => choose(id);
  });
}
