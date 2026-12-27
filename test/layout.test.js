import { expect, test } from 'bun:test';
import { computeLayout } from '../src/layout.js';

const area = { x: 0, y: 40, width: 1921, height: 1041 };
const covered = (cells) => cells.reduce((sum, c) => sum + c.width * c.height, 0);

test('every layout fills the area exactly, for any pane count', () => {
  for (const mode of ['auto', 'columns', 'rows', 'focus']) {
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
