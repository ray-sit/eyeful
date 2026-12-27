import { bare, pickSuggestions } from './suggest.js';

const FRESH = 60_000;

/** The list of suggestions below an address box. `isAllowed` tells whether the history may be read. */
export function createSuggestions(isAllowed) {
  const list = document.createElement('div');
  Object.assign(list, { id: 'suggestions', className: 'suggestions', hidden: true });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Suggestions');
  list.onpointerdown = (e) => e.preventDefault(); // keep the focus in the address box
  document.body.append(list);

  let input = null;
  let choose = null;
  let items = [];
  let selected = -1;
  let typed = '';
  let request = 0;
  let recent = { time: 0, items: [] };

  function close() {
    request++;
    items = [];
    selected = -1;
    list.hidden = true;
    input?.setAttribute('aria-expanded', 'false');
    input?.removeAttribute('aria-activedescendant');
  }

  function mark(index) {
    selected = index;
    [...list.children].forEach((row, i) => row.setAttribute('aria-selected', i === index));
    if (index < 0) return input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-activedescendant', `suggestion-${index}`);
    list.children[index].scrollIntoView({ block: 'nearest' });
  }

  function draw() {
    list.replaceChildren(...items.map(({ text, title, url }, i) => {
      const row = document.createElement('div');
      Object.assign(row, { id: `suggestion-${i}`, className: 'suggestion', title: url });
      row.setAttribute('role', 'option');
      for (const [className, content] of [['address', text], ['title', title]]) {
        row.append(Object.assign(document.createElement('span'), { className, textContent: content }));
      }
      row.onclick = () => choose(url);
      return row;
    }));
    list.hidden = items.length === 0;
    input.setAttribute('aria-expanded', String(!list.hidden));
    if (list.hidden) return;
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
  }

  async function show(text, canComplete) {
    const own = ++request;
    if (!isAllowed()) return close();
    if (Date.now() - recent.time > FRESH) {
      recent = { time: Date.now(), items: await chrome.history.search({ text: '', maxResults: 5000, startTime: 0 }) };
    }
    const older = text.trim() ? await chrome.history.search({ text, maxResults: 100, startTime: 0 }) : [];
    if (own !== request) return; // a newer keystroke is already being answered, or the box was left
    typed = text;
    items = pickSuggestions([...recent.items, ...older], text);
    draw();
    mark(-1);
    if (!canComplete || !items[0]?.completes || input.value !== text) return;
    if (!items[0].text.toLowerCase().startsWith(text.toLowerCase())) return; // typed with https:// or www.
    input.value = text + items[0].text.slice(text.length);
    input.setSelectionRange(text.length, input.value.length);
    mark(0);
  }

  return {
    close,
    /** Starts for an address box that got the focus. `onChoose` opens an address. */
    open(box, onChoose) {
      input = box;
      choose = onChoose;
      show('', false);
    },
    /** Answers a keystroke. Like the browser, it does not finish the address while you delete. */
    type(e) {
      const atEnd = input.selectionStart === input.value.length;
      mark(-1); // what is marked no longer matches the text
      show(input.value, Boolean(e.inputType?.startsWith('insert')) && !e.isComposing && atEnd && bare(input.value) !== '');
    },
    /** Moves through the list. Returns whether it used the key. */
    step(by) {
      if (!items.length) return false;
      const next = selected + by;
      mark(next < -1 ? items.length - 1 : next >= items.length ? -1 : next);
      input.value = selected < 0 ? typed : items[selected].text;
      return true;
    },
    /** The address of the marked suggestion, if there is one. */
    chosen: () => items[selected]?.url ?? null,
  };
}
