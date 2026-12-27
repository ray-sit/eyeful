/* exported drawPeek */
/** The labels of the small pictures of the other panes. A click anywhere on one goes to that pane. */
function drawPeek(strip, cards, choose) {
  while (strip.children.length > cards.length) strip.lastChild.remove();
  while (strip.children.length < cards.length) {
    const card = Object.assign(document.createElement('button'), { className: 'peek-card' });
    for (const className of ['number', 'title', 'icon']) card.append(Object.assign(document.createElement('span'), { className }));
    strip.append(card);
  }
  cards.forEach(({ id, number, title, isAudible, x, y, width, height }, i) => {
    const card = strip.children[i];
    const [numberPart, titlePart, soundPart] = card.children;
    Object.assign(card.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    numberPart.textContent = number;
    titlePart.textContent = title;
    soundPart.textContent = isAudible ? '\uE767' : '';
    card.title = `Go to pane ${number}: ${title}`;
    card.onclick = () => choose(id);
  });
}
