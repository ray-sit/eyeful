/* exported drawRows */
/** Fills the list of suggestions. A star marks the saved ones. */
function drawRows(list, items) {
  list.replaceChildren(...items.map(({ text, title, url, saved }, i) => {
    const row = document.createElement('div');
    Object.assign(row, { id: `suggestion-${i}`, className: 'suggestion', title: url });
    row.setAttribute('role', 'option');
    for (const [className, content] of [...(saved ? [['star', '\uE735']] : []), ['address', text], ['title', title]]) {
      row.append(Object.assign(document.createElement('span'), { className, textContent: content }));
    }
    return row;
  }));
}
