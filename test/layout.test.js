import { expect, test } from 'bun:test';
import { PANEL_SIDES, arrange, moveDivider, readSizes } from '../src/layout.js';

const area = { x: 0, y: 40, width: 1921, height: 1041 };
const computeLayout = (...args) => arrange(...args).cells;
const covered = (cells) => cells.reduce((sum, c) => sum + c.width * c.height, 0);

test('every layout fills the area exactly, for any pane count', () => {
  for (const mode of ['auto', 'columns', 'rows']) {
    for (let n = 1; n <= 16; n++) {
      const cells = computeLayout(mode, n, area);
      expect(cells).toHaveLength(n);
      expect(covered(cells)).toBe(area.width * area.height);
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
      expect(covered(cells) + covered(dividers)).toBe(area.width * area.height);
      for (const d of dividers) {
        const sizes = { [d.key]: moveDivider(d, d.edges[d.index] + 37) };
        const after = arrange(mode, n, area, { gap: 6, sizes });
        expect(covered(after.cells) + covered(after.dividers)).toBe(area.width * area.height);
      }
    }
  }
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

test('a crowded focus panel scrolls instead of shrinking its panes', () => {
  for (const side of PANEL_SIDES) {
    const [at, length] = ['right', 'left'].includes(side) ? ['y', 'height'] : ['x', 'width'];
    const options = { gap: 6, headerHeight: 34, side, bar: 12 };
    const first = arrange('focus', 16, area, options);
    expect(first.cells).toHaveLength(16);
    expect(first.panel.offset).toBe(0);
    expect(first.cells[1][at]).toBe(area[at]);
    const { width, height } = first.cells[1];
    expect(width / (height - 34)).toBeCloseTo(16 / 9, 0);
    const last = arrange('focus', 16, area, { ...options, scroll: 1e6 });
    expect(last.cells[15][at] + last.cells[15][length]).toBe(area[at] + area[length]);
    expect(last.cells[0]).toEqual(first.cells[0]); // the large pane stays where it is
  }
});
