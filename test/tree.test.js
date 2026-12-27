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
      if (cells.reduce((sum, c) => sum + c.width * c.height, 0) < area.width * area.height) continue; // Custom fills a short row of Auto
      const { tree, order } = treeOf(cells);
      expect(custom(tree).cells).toEqual(order.map((i) => cells[i]));
    }
  }
});

test('three panes can become one tall pane beside two others', () => {
  const start = treeOf(auto(3)).tree; // two above one wide pane
  expect(custom(start).cells[2].width).toBe(1200);
  const { tree, order } = movePane({ layout: 'custom', tree: start, count: 3, from: 2, to: 0, place: 'left' });
  expect(order).toEqual([2, 0, 1]);
  // Dropped at the left edge of the whole row: three columns. Then the last one goes below the second.
  const next = movePane({ layout: 'custom', tree, count: 3, from: 2, to: 1, place: 'bottom' });
  expect(next.tree).toMatchObject({ axis: 'x', items: [P, { axis: 'y', items: [P, P] }] });
  expect(custom(next.tree).cells[0].height).toBe(900);
});

test('outside Custom, moving a pane only changes the order', () => {
  const tree = treeOf(auto(4)).tree; // kept for when you go back to Custom
  const move = (from, to, place) => movePane({ layout: 'columns', tree, count: 4, from, to, place });
  expect(move(0, 3, 'middle')).toEqual({ tree, order: [3, 1, 2, 0] });
  expect(move(0, 2, 'right')).toEqual({ tree, order: [1, 2, 0, 3] });
  expect(move(3, 1, 'left')).toEqual({ tree, order: [0, 3, 1, 2] });
});

test('each layout only offers the sides that make sense in it', () => {
  const cells = [area];
  const places = (layout) => [[5, 500], [1195, 500], [600, 45], [600, 935], [600, 500]].map(([x, y]) => dropAt(layout, cells, x, y).place);
  expect(places('custom')).toEqual(['left', 'right', 'top', 'bottom', 'middle']);
  expect(places('columns')).toEqual(['left', 'right', 'middle', 'middle', 'middle']);
  expect(places('rows')).toEqual(['middle', 'middle', 'top', 'bottom', 'middle']);
  for (const layout of ['auto', 'focus']) expect(places(layout)).toEqual(Array(5).fill('middle'));
});

test('every move keeps all panes and fills the area', () => {
  for (let count = 2; count <= 9; count++) {
    let { tree } = treeOf(auto(count));
    for (let i = 0; i < 40; i++) {
      const [from, to] = [i % count, (i * 5 + 1) % count];
      if (from === to) continue;
      const moved = movePane({ layout: 'custom', tree, count, from, to, place: ['left', 'bottom', 'right', 'top'][i % 4] });
      expect(moved.order.toSorted((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, n) => n));
      tree = moved.tree;
      const { cells: after } = custom(tree);
      expect(after).toHaveLength(count);
      expect(after.reduce((sum, c) => sum + c.width * c.height, 0)).toBe(1200 * 900);
      expect(readTree(JSON.parse(JSON.stringify(tree)))).toEqual(tree);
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
  expect(dropAt('custom', cells, 300, 260)).toMatchObject({ index: 0, place: 'middle' });
  expect(dropAt('custom', cells, 590, 260)).toMatchObject({ index: 0, place: 'right', box: { x: 300, width: 300 } });
  expect(dropAt('custom', cells, 900, 930)).toMatchObject({ index: 3, place: 'bottom', box: { y: 715, height: 225 } });
  expect(dropAt('custom', cells, 300, 10)).toBeNull();
  expect(['left', 'right', 'top', 'bottom'].map((side) => neighbour(cells, 0, side))).toEqual([-1, 1, -1, 2]);
});

test('unusable saved trees are dropped', () => {
  for (const bad of [undefined, 'x', {}, { axis: 'x', sizes: [1], items: [P] }, { axis: 'x', sizes: [1, -1], items: [P, P] }, { axis: 'y', sizes: [1, 1], items: [P, {}] }]) {
    expect(readTree(bad)).toBeNull();
  }
});
