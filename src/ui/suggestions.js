/* exported wireSuggestions */
/**
 * The suggestions of the address boxes. `find` looks them up for a text, `draw` shows them for a box (or hides them if
 * there are none), and `mark` shows which one is chosen, or none with -1.
 */
function wireSuggestions({ find, draw, mark }) {
  let input = null;
  let items = [];
  let selected = -1;
  let typed = '';
  let request = 0;

  function choose(index) {
    selected = index;
    mark(index, input);
  }

  async function show(text, canComplete) {
    const own = ++request;
    const found = await find(text);
    if (own !== request) return; // a newer keystroke is already being answered, or the box was left
    typed = text;
    items = found;
    draw(items, input);
    choose(-1);
    if (!canComplete || !items[0]?.completes || input.value !== text) return;
    if (!items[0].text.toLowerCase().startsWith(text.toLowerCase())) return; // typed with https:// or www.
    input.value = text + items[0].text.slice(text.length);
    input.setSelectionRange(text.length, input.value.length);
    choose(0);
  }

  return {
    /** Starts for a box that got the focus. */
    open(box) {
      input = box;
      show('', false);
    },
    close() {
      request++;
      items = [];
      selected = -1;
      if (input) draw(items, input);
    },
    /** Answers a keystroke. Like the browser, it does not finish the address while you delete. */
    type(e) {
      const atEnd = input.selectionStart === input.value.length;
      choose(-1); // what is marked no longer matches the text
      show(input.value, Boolean(e.inputType?.startsWith('insert')) && !e.isComposing && atEnd && input.value.trim() !== '');
    },
    /** Moves through the list. Returns whether it used the key. */
    step(by) {
      if (!items.length) return false;
      const next = selected + by;
      choose(next < -1 ? items.length - 1 : next >= items.length ? -1 : next);
      input.value = selected < 0 ? typed : items[selected].text;
      return true;
    },
    /** The address of the marked suggestion, if there is one. */
    chosen: () => items[selected]?.url ?? null,
  };
}
