import { expect, test } from 'bun:test';
import { arrange } from '../src/layout.js';
import { countPanes, dropAt, fitTree, insertPane, movePane, neighbour, readTree, removePane, resizeTree, treeOf } from '../src/tree.js';

const P = 'pane';
const area = { x: 0, y: 40, width: 1200, height: 900 };
const auto = (count, gap = 0) => arrange('auto', count, area, { gap }).cells;
const custom = (tree, gap = 0) => arrange('custom', countPanes(tree), area, { tree, gap });

test('starts out looking the same as the layout before it', () => {
  for (const mode of ['auto', 'columns', 'rows', 'focus']) {
    for (let count = 1; count <= 16; count++) {
      const { cells } = arrange(mode, count, area, { perPage: 15 });
      const { tree, order } = treeOf(cells);
      expect(custom(tree).cells).toEqual(order.map((i) => cells[i]));
    }
  }
});

test('three panes can become one tall pane beside two others', () => {
  const cells = auto(3); // two above one wide pane
  expect(cells[2].width).toBe(1200);
  const { layout, tree, order } = movePane({ layout: 'auto', tree: null, cells, from: 2, to: 0, place: 'left' });
  expect([layout, order]).toEqual(['custom', [2, 0, 1]]);
  // Dropped at the left edge of the whole row: three columns. Then the last one goes below the second.
  const next = movePane({ layout, tree, cells: custom(tree).cells, from: 2, to: 1, place: 'bottom' });
  expect(next.tree).toMatchObject({ axis: 'x', items: [P, { axis: 'y', items: [P, P] }] });
  expect(custom(next.tree).cells[0].height).toBe(900);
});

test('dropping in the middle swaps two panes, and lines keep their layout', () => {
  const cells = arrange('columns', 4, area).cells;
  expect(movePane({ layout: 'columns', cells, from: 0, to: 3, place: 'middle' }).order).toEqual([3, 1, 2, 0]);
  expect(movePane({ layout: 'columns', cells, from: 0, to: 2, place: 'right' })).toMatchObject({ layout: 'columns', order: [1, 2, 0, 3] });
  expect(movePane({ layout: 'columns', cells, from: 3, to: 1, place: 'left' }).order).toEqual([0, 3, 1, 2]);
  expect(movePane({ layout: 'columns', cells, from: 3, to: 1, place: 'top' }).layout).toBe('custom');
});

test('every move keeps all panes and fills the area', () => {
  for (let count = 2; count <= 9; count++) {
    let state = { layout: 'auto', tree: null };
    for (let i = 0; i < 40; i++) {
      const cells = state.tree ? custom(state.tree).cells : auto(count);
      const [from, to] = [i % count, (i * 5 + 1) % count];
      if (from === to) continue;
      state = movePane({ ...state, cells, from, to, place: ['left', 'bottom', 'right', 'top'][i % 4] });
      expect(state.order.toSorted((a, b) => a - b)).toEqual(cells.map((_, n) => n));
      const { cells: after } = custom(state.tree);
      expect(after).toHaveLength(count);
      expect(after.reduce((sum, c) => sum + c.width * c.height, 0)).toBe(1200 * 900);
      expect(readTree(JSON.parse(JSON.stringify(state.tree)))).toEqual(state.tree);
    }
  }
});

test('panes can be added, removed and fitted', () => {
  const { tree, index } = insertPane(P, 0, 'right');
  expect(index).toBe(1);
  expect(insertPane(tree, 1, 'right').tree.items).toEqual([P, P, P]); // one line, not boxes in boxes
  expect(removePane(insertPane(tree, 1, 'bottom').tree, 0)).toMatchObject({ axis: 'y', items: [P, P] });
  for (let count = 1; count <= 16; count++) expect(countPanes(fitTree(tree, count))).toBe(count);
  expect(fitTree(null, 4)).toMatchObject({ axis: 'x', items: [{ axis: 'y' }, { axis: 'y' }] });
});

test('a divider changes only its own box', () => {
  const tree = { axis: 'x', sizes: [1, 1], items: [P, { axis: 'y', sizes: [1, 1], items: [P, P] }] };
  const inner = custom(tree, 6).dividers.find((d) => d.axis === 'y');
  expect(inner.key).toBe('custom.1');
  expect(custom(resizeTree(tree, inner.key, [2, 1])).cells.map((c) => c.height)).toEqual([900, 600, 300]);
  expect(resizeTree(tree, 'custom', null).sizes).toEqual([1, 1]);
});

test('finds where a pane is dropped, and the pane beside another', () => {
  const cells = auto(4); // 2 x 2
  expect(dropAt(cells, 300, 260)).toMatchObject({ index: 0, place: 'middle' });
  expect(dropAt(cells, 590, 260)).toMatchObject({ index: 0, place: 'right', box: { x: 300, width: 300 } });
  expect(dropAt(cells, 900, 930)).toMatchObject({ index: 3, place: 'bottom', box: { y: 715, height: 225 } });
  expect(dropAt(cells, 300, 10)).toBeNull();
  expect(['left', 'right', 'top', 'bottom'].map((side) => neighbour(cells, 0, side))).toEqual([-1, 1, -1, 2]);
});

test('unusable saved trees are dropped', () => {
  for (const bad of [undefined, 'x', {}, { axis: 'x', sizes: [1], items: [P] }, { axis: 'x', sizes: [1, -1], items: [P, P] }, { axis: 'y', sizes: [1, 1], items: [P, {}] }]) {
    expect(readTree(bad)).toBeNull();
  }
});
