/* exported drawMore */
/** The button for the other layouts. It takes the icon and name of the one in use, if it is one of them. */
function drawMore(button, layout) {
  const name = { columns: 'Columns', rows: 'Rows', custom: 'Custom' }[layout];
  for (const icon of button.querySelectorAll('[data-for]')) icon.toggleAttribute('hidden', icon.dataset.for !== (name ? layout : 'more'));
  button.querySelector('.label').textContent = name ?? 'More';
  button.title = name ? `${name}. Click for more layouts` : 'More layouts: Columns, Rows, Custom';
  button.classList.toggle('on', Boolean(name));
}
