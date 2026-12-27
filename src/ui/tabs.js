/* exported wireTabs */
/** Turns the sections of a window into tabs. Returns a function that shows the tab an element is on. */
function wireTabs(root) {
  const list = root.querySelector('.tabs');
  const sections = [...root.querySelectorAll('.tab-pages > section')];
  const show = (section, focus) => {
    sections.forEach((other, i) => {
      const on = other === section;
      other.classList.toggle('on', on);
      list.children[i].classList.toggle('on', on);
      list.children[i].setAttribute('aria-selected', on);
      list.children[i].tabIndex = on ? 0 : -1;
      if (on && focus) list.children[i].focus();
    });
  };
  list.setAttribute('role', 'tablist');
  sections.forEach((section, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.textContent = section.getAttribute('aria-label');
    tab.setAttribute('role', 'tab');
    section.setAttribute('role', 'tabpanel');
    tab.onclick = () => show(section);
    tab.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step && !e.altKey) show(sections[(i + step + sections.length) % sections.length], true);
    };
    list.append(tab);
  });
  show(sections[0]);
  return (element) => show(element.closest('.tab-pages > section'));
}
