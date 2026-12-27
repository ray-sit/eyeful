import { pickSuggestions } from './suggest.js';
import { drawRows } from './suggestion-rows.js';
import { wireSuggestions } from './suggestions.js';

const FRESH = 60_000;

/** The list of suggestions below an address box. `isAllowed` tells whether the history may be read. */
export function createSuggestions(isAllowed, open) {
  const list = document.createElement('div');
  Object.assign(list, { id: 'suggestions', className: 'suggestions', hidden: true });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Suggestions');
  document.body.append(list);
  let recent = { time: 0, items: [] };

  const suggestions = wireSuggestions({
    async find(text) {
      if (!isAllowed()) return [];
      if (Date.now() - recent.time > FRESH) {
        recent = { time: Date.now(), items: await chrome.history.search({ text: '', maxResults: 5000, startTime: 0 }) };
      }
      const older = text.trim() ? await chrome.history.search({ text, maxResults: 100, startTime: 0 }) : [];
      return pickSuggestions([...recent.items, ...older], text);
    },
    draw(items, input) {
      drawRows(list, items);
      list.hidden = items.length === 0;
      input.setAttribute('aria-expanded', String(!list.hidden));
      if (list.hidden) return input.removeAttribute('aria-activedescendant');
      const box = input.getBoundingClientRect();
      const width = Math.min(Math.max(box.width, 320), innerWidth - 8);
      const [below, above] = [innerHeight - box.bottom - 8, box.top - 8];
      const isAbove = below < Math.min(list.scrollHeight, 200) && above > below;
      Object.assign(list.style, {
        left: `${Math.max(4, Math.min(box.left, innerWidth - width - 4))}px`,
        width: `${width}px`,
        maxHeight: `${isAbove ? above : below}px`,
        top: isAbove ? 'auto' : `${box.bottom + 4}px`,
        bottom: isAbove ? `${innerHeight - box.top + 4}px` : 'auto',
      });
    },
    mark(index, input) {
      [...list.children].forEach((row, i) => row.setAttribute('aria-selected', i === index));
      if (index < 0) return input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-activedescendant', `suggestion-${index}`);
      list.children[index].scrollIntoView({ block: 'nearest' });
    },
  });
  list.onpointerdown = (e) => e.preventDefault(); // keep the focus in the address box
  list.onclick = (e) => {
    const row = e.target.closest('.suggestion');
    if (row) open(row.title);
  };
  return suggestions;
}
