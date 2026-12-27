import { expect, test } from 'bun:test';
import { PANEL_SIDES, arrange, floatAt, moveDivider, placeOf, readSizes, readTools, readZoom, stepZoom, peekTiles } from '../src/layout.js';

const area = { x: 0, y: 40, width: 1921, height: 1041 };
const computeLayout = (...args) => arrange(...args).cells;
const covered = (cells) => cells.reduce((sum, c) => sum + c.width * c.height, 0);

/** What is empty beside a short last row of the Auto layout. */
const emptyArea = (cells) => {
  const row = cells.filter((c) => c.y === cells.at(-1).y);
  return (area.width - (row.at(-1).x + row.at(-1).width - row[0].x)) * row[0].height;
};

test('every layout fills the area exactly, for any pane count', () => {
  for (const mode of ['auto', 'columns', 'rows']) {
    for (let n = 1; n <= 16; n++) {
      const cells = computeLayout(mode, n, area);
      expect(cells).toHaveLength(n);
      expect(covered(cells) + emptyArea(cells)).toBe(area.width * area.height);
      if (mode !== 'auto') expect(emptyArea(cells)).toBe(0);
      for (const c of cells) {
        expect(c.x >= 0 && c.y >= 40 && c.x + c.width <= 1921 && c.y + c.height <= 1081).toBe(true);
      }
    }
  }
});

test('four panes on a 16:9 screen form a 2x2 grid', () => {
  const cells = computeLayout('auto', 4, { x: 0, y: 0, width: 1920, height: 1080 });
  expect(cells[3]).toEqual({ x: 960, y: 540, width: 960, height: 540 });
});

test('auto gives every pane the same size, with a short last row in the middle', () => {
  const box = { x: 0, y: 0, width: 1920, height: 1080 };
  expect(computeLayout('auto', 3, box)[2]).toEqual({ x: 480, y: 540, width: 960, height: 540 });
  for (const gap of [0, 3, 6]) {
    for (let n = 1; n <= 16; n++) {
      for (const side of ['width', 'height']) {
        const sizes = computeLayout('auto', n, area, { gap }).map((c) => c[side]);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(gap + 1);
      }
    }
  }
});

test('auto can stretch a short last row', () => {
  const box = { x: 0, y: 0, width: 1920, height: 1080 };
  expect(computeLayout('auto', 3, box, { stretch: true })[2]).toEqual({ x: 0, y: 540, width: 1920, height: 540 });
  for (let n = 1; n <= 16; n++) expect(covered(computeLayout('auto', n, area, { stretch: true }))).toBe(area.width * area.height);
});

test('focus makes the first pane the largest', () => {
  const [main, ...rest] = computeLayout('focus', 5, area);
  for (const c of rest) expect(c.width * c.height).toBeLessThan(main.width * main.height);
});

test('no panes gives no cells', () => {
  expect(computeLayout('auto', 0, area)).toEqual([]);
});

test('a moved divider changes only the panes beside it, and survives a window resize', () => {
  const box = { x: 0, y: 0, width: 1200, height: 600 };
  const { cells, dividers } = arrange('columns', 3, box);
  expect(dividers.map((d) => d.edges[d.index])).toEqual([400, 800]);
  const sizes = { [dividers[0].key]: moveDivider(dividers[0], 600) };
  const moved = arrange('columns', 3, box, { sizes }).cells;
  expect(moved.map((c) => c.width)).toEqual([600, 200, 400]);
  expect(moved[2]).toEqual(cells[2]);
  expect(arrange('columns', 3, { ...box, width: 2400 }, { sizes }).cells.map((c) => c.width)).toEqual([1200, 400, 800]);
  expect(arrange('columns', 4, box, { sizes }).cells.map((c) => c.width)).toEqual([300, 300, 300, 300]);
});

test('a divider cannot squash a pane', () => {
  const [divider] = arrange('columns', 2, { x: 0, y: 0, width: 1000, height: 600 }).dividers;
  expect(moveDivider(divider, -500)[0]).toBeCloseTo(0.16);
  expect(moveDivider(divider, 5000)[1]).toBeCloseTo(0.16);
});

test('every gap has a divider, and moving one keeps the area filled', () => {
  for (const mode of ['auto', 'columns', 'rows']) {
    for (let n = 2; n <= 16; n++) {
      const { cells, dividers } = arrange(mode, n, area, { gap: 6 });
      expect(covered(cells) + covered(dividers) + emptyArea(cells)).toBe(area.width * area.height);
      for (const d of dividers) {
        const sizes = { [d.key]: moveDivider(d, d.edges[d.index] + 37) };
        const after = arrange(mode, n, area, { gap: 6, sizes });
        expect(covered(after.cells) + covered(after.dividers) + emptyArea(after.cells)).toBe(area.width * area.height);
      }
    }
  }
});

test('without a gap, a divider lies over the panes and still moves their edge', () => {
  const box = { x: 0, y: 0, width: 1200, height: 600 };
  const { cells, dividers } = arrange('auto', 4, box, { grab: 8 });
  expect(covered(cells)).toBe(1200 * 600);
  const [across, down] = [dividers.find((d) => d.axis === 'y'), dividers.find((d) => d.axis === 'x')];
  expect([across.y, across.height]).toEqual([292, 8]); // above the edge: below it the address bar appears
  expect([down.x, down.width]).toEqual([596, 8]);
  expect(arrange('auto', 4, box, { grab: 8, sizes: { [across.key]: moveDivider(across, 400) } }).cells.map((c) => c.height)).toEqual([400, 400, 200, 200]);
});

test('unusable saved sizes are dropped', () => {
  expect(readSizes(undefined)).toEqual({});
  expect(readSizes({ a: [1, 2], b: 'x', c: [1, -1], d: [1, null] })).toEqual({ a: [1, 2] });
});

test('the focus panel can be on any side, and fills it while the panes fit', () => {
  for (const side of PANEL_SIDES) {
    const { cells: [main, ...rest], dividers, panel } = arrange('focus', 4, area, { gap: 6, side });
    expect(panel).toBe(null);
    expect(covered([main, ...rest]) + covered(dividers)).toBe(area.width * area.height);
    for (const c of rest) {
      expect({ right: c.x > main.x, left: c.x < main.x, bottom: c.y > main.y, top: c.y < main.y }[side]).toBe(true);
      expect(c.width * c.height).toBeLessThan(main.width * main.height);
    }
  }
});

test('a crowded focus panel gets pages instead of shrinking its panes', () => {
  for (const side of PANEL_SIDES) {
    const [at, length] = ['right', 'left'].includes(side) ? ['y', 'height'] : ['x', 'width'];
    const options = { gap: 6, headerHeight: 34, side, pager: 28 };
    const first = arrange('focus', 16, area, options);
    const { per, pages } = first.panel;
    expect(first.panel.page).toBe(0);
    expect(pages).toBe(Math.ceil(15 / per));
    expect(first.cells).toHaveLength(16);
    expect(first.cells.filter(Boolean)).toHaveLength(per + 1);
    expect(first.cells[per][at] + first.cells[per][length]).toBe(first.panel[at]); // the buttons come after the panes
    expect(first.panel[at] + first.panel[length]).toBe(area[at] + area[length]);

    // Every pane is on exactly one page, always in the same places, and the large one stays where it is.
    const seen = [];
    for (let page = 0; page < pages; page++) {
      const { cells, dividers } = arrange('focus', 16, area, { ...options, start: page * per });
      expect(cells[0]).toEqual(first.cells[0]);
      const shown = cells.flatMap((cell, i) => (cell && i ? [i] : []));
      shown.forEach((i, place) => expect(cells[i]).toEqual(first.cells[place + 1]));
      expect(dividers).toHaveLength(shown.length); // one beside the large pane, the others between the panes
      seen.push(...shown);
    }
    expect(seen).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(arrange('focus', 16, area, { ...options, start: 99 }).panel.page).toBe(pages - 1); // after closing panes
  }
});

test('the panes on each page of the focus panel can be chosen', () => {
  const pagesWith = (perPage, count = 7) => arrange('focus', count, area, { perPage, pager: 28 }).panel?.pages;
  expect(pagesWith(1)).toBe(6);
  expect(pagesWith(4)).toBe(2);
  expect(pagesWith(6)).toBe(undefined); // they all fit on one
  expect(pagesWith(15, 16)).toBe(undefined);
});

test('in full screen the page buttons lie over the panes', () => {
  const { cells, panel } = arrange('focus', 16, area, { pager: 28, overlay: true });
  const last = cells.findLast(Boolean);
  expect(last.y + last.height).toBe(area.y + area.height);
  expect(panel.y + panel.height).toBe(area.y + area.height);
});

test('a window without any room still gives every pane a page', () => {
  const { cells, panel } = arrange('focus', 5, { x: 0, y: 0, width: 0, height: 0 }, { headerHeight: 34, pager: 28 });
  expect(cells).toHaveLength(5);
  expect(panel?.per ?? 1).toBeGreaterThan(0);
});

test('the floating tools stay inside the window and keep their place when it changes size', () => {
  const size = { width: 200, height: 40 };
  const start = floatAt(readTools(), size, area);
  expect(start.x + size.width / 2).toBeCloseTo(area.x + area.width / 2, -1);
  expect(start.y + size.height).toBe(area.y + area.height - 10);
  expect(floatAt(placeOf({ x: 300, y: 200 }, size, area), size, area)).toEqual({ x: 300, y: 200 });
  const corner = placeOf({ x: 1e5, y: -1e5 }, size, area);
  expect(corner).toEqual({ x: 1, y: 0 });
  const small = { x: 0, y: 0, width: 400, height: 300 };
  expect(floatAt(corner, size, small)).toEqual({ x: 190, y: 10 });
  expect(readTools({ x: 'a', y: 7, small: 1 })).toEqual({ x: 0.5, y: 1, small: false });
});

test('zoom goes up and down in steps, and stops at the ends', () => {
  expect(stepZoom(1, 1)).toBe(1.1);
  expect(stepZoom(1, -1)).toBe(0.9);
  expect(stepZoom(2, 1)).toBe(2);
  expect(stepZoom(0.5, -1)).toBe(0.5);
  expect(stepZoom(1.75, 0)).toBe(1);
  expect(readZoom(3)).toBe(1);
  expect(readZoom(0.75)).toBe(0.75);
});

test('the small pictures of the other panes fit in a strip at the side', () => {
  for (const area of [{ x: 0, y: 74, width: 1440, height: 740 }, { x: 0, y: 0, width: 2560, height: 1440 }, { x: 0, y: 74, width: 700, height: 500 }]) {
    for (const side of ['right', 'left', 'bottom']) {
      for (let count = 1; count <= 15; count++) {
        const { box, tiles } = peekTiles(count, area, side);
        expect(tiles).toHaveLength(count);
        expect(side === 'bottom' ? box.height / area.height : box.width / area.width).toBeLessThanOrEqual(0.7);
        for (const [i, t] of tiles.entries()) {
          expect(t.x >= box.x && t.y >= box.y && t.x + t.width <= box.x + box.width && t.y + t.height <= box.y + box.height).toBe(true);
          expect(tiles.slice(i + 1).every((o) => o.x >= t.x + t.width || o.x + o.width <= t.x || o.y >= t.y + t.height || o.y + o.height <= t.y)).toBe(true);
        }
      }
    }
  }
  const { box, tiles } = peekTiles(2, { x: 0, y: 74, width: 1440, height: 740 }, 'right');
  expect(box).toEqual({ x: 1100, y: 74, width: 340, height: 740 });
  expect(tiles[0].width).toBe(320);
  const four = peekTiles(4, { x: 0, y: 74, width: 1440, height: 740 }, 'left').tiles;
  expect(new Set(four.map((t) => t.x)).size).toBe(1); // smaller, but still in one line
  const five = peekTiles(5, { x: 0, y: 74, width: 1440, height: 740 }, 'left');
  expect([five.hasPictures, five.tiles[0].height, five.box.width]).toEqual([false, 34, 340]);
});
