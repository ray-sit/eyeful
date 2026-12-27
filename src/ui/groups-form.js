/* exported wireGroups */
/**
 * Runs the Groups window. `run(action, name, value)` does the work and resolves to
 * { groups, canUndo, error }; `close` closes the window. `newPlace` names what else a group can open in.
 */
function wireGroups(form, run, close, newPlace) {
  const list = form.querySelector('.group-list');
  const error = form.querySelector('[role=alert]');

  const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  const iconButton = (glyph, label) => {
    const button = Object.assign(make('button', 'icon', glyph), { type: 'button', title: label });
    button.setAttribute('aria-label', label);
    return button;
  };

  /** The first click asks, the second one does it. */
  function confirmFirst(button, question, action) {
    const { textContent, className } = button;
    button.onclick = () => {
      if (button.classList.contains('asking')) return action();
      button.className = 'asking';
      button.textContent = question;
    };
    button.onblur = () => Object.assign(button, { textContent, className });
  }

  async function act(action, name, value) {
    const state = await run(action, name, value);
    error.textContent = state.error ?? '';
    if (!state.error) draw(state);
    return !state.error;
  }

  async function finish(action, name) {
    if (await act(action, name)) close();
  }

  function rename(row, group) {
    const input = Object.assign(make('input', 'name'), { value: group.name, maxLength: 40, spellcheck: false });
    input.setAttribute('aria-label', `New name for ${group.name}`);
    const save = Object.assign(make('button', 'primary', 'Rename'), { type: 'button' });
    save.onclick = () => act('rename', group.name, input.value);
    input.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault(); // Enter would save the open panes, and Escape would close the window
      e.stopPropagation();
      if (e.key === 'Enter') save.click();
      else act('list');
    };
    row.replaceChildren(input, save);
    input.select();
  }

  function draw({ groups, canUndo }) {
    list.replaceChildren(...groups.map((group) => {
      const row = make('li');
      const open = Object.assign(make('button', 'open', group.name), { type: 'button' });
      open.title = `Open ${group.name}. It replaces the panes that are open now.`;
      open.append(make('span', 'count', group.panes.length === 1 ? '1 pane' : `${group.panes.length} panes`));
      open.onclick = () => finish('open', group.name);
      const update = iconButton('\uE74E', `Replace ${group.name} with the panes open now`);
      confirmFirst(update, 'Replace?', () => act('update', group.name));
      const edit = iconButton('\uE70F', `Rename ${group.name}`);
      edit.onclick = () => rename(row, group);
      const remove = iconButton('\uE74D', `Delete ${group.name}`);
      confirmFirst(remove, 'Delete?', () => act('delete', group.name));
      row.append(open);
      if (newPlace) {
        const elsewhere = iconButton('\uE8A7', `Open ${group.name} in a new ${newPlace}`);
        elsewhere.onclick = () => finish('openNew', group.name);
        row.append(elsewhere);
      }
      row.append(update, edit, remove);
      return row;
    }));
    form.querySelector('.none').hidden = groups.length > 0;
    form.querySelector('.undo').hidden = !canUndo;
  }

  form.querySelector('.undo').onclick = () => finish('undo');
  form.querySelector('.close').onclick = close;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (await act('save', form.groupName.value)) form.groupName.value = '';
    form.groupName.focus();
  };
  return () => act('list');
}
