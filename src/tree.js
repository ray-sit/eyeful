// The Custom layout: boxes split into columns or rows, again and again, like the Terminator terminal.
// A tree is either PANE or { axis, sizes, items }. Its panes, read in order, are pane 1, 2, 3 and so on.

const PANE = 'pane';
const MAX_DEPTH = 16;

const countPanes = (tree) => (tree === PANE ? 1 : tree.items.reduce((sum, item) => sum + countPanes(item), 0));

/** Reads a saved tree. Returns null if it is not usable. */
function readTree(saved, depth = 0) {
  if (saved === PANE) return PANE;
  if (!['x', 'y'].includes(saved?.axis) || !Array.isArray(saved.items) || !Array.isArray(saved.sizes)) return null;
  if (depth >= MAX_DEPTH || saved.items.length < 2 || saved.items.length !== saved.sizes.length) return null;
  if (!saved.sizes.every((share) => Number.isFinite(share) && share > 0)) return null;
  const items = saved.items.map((item) => readTree(item, depth + 1));
  return items.every(Boolean) ? { axis: saved.axis, sizes: saved.sizes, items } : null;
}

/** Puts something in the place of one item. Boxes in a box with the same direction become part of it. */
function replaceItem({ axis, sizes, items }, at, item) {
  if (item === null) {
    if (items.length === 2) return items[1 - at];
    return { axis, sizes: sizes.toSpliced(at, 1), items: items.toSpliced(at, 1) };
  }
  if (item.axis !== axis) return { axis, sizes, items: items.with(at, item) };
  const total = item.sizes.reduce((sum, share) => sum + share, 0);
  const shares = item.sizes.map((share) => (share / total) * sizes[at]);
  return { axis, sizes: sizes.toSpliced(at, 1, ...shares), items: items.toSpliced(at, 1, ...item.items) };
}

/** Changes the pane with this number, counted from 0, to what `change` returns; null removes it. */
function changePane(tree, index, change) {
  if (tree === PANE) return change();
  let at = 0;
  let rest = index;
  while (at < tree.items.length - 1 && rest >= countPanes(tree.items[at])) rest -= countPanes(tree.items[at++]);
  return replaceItem(tree, at, changePane(tree.items[at], rest, change));
}

const isBefore = (place) => place === 'left' || place === 'top';
const axisOf = (place) => (place === 'left' || place === 'right' ? 'x' : 'y');

/** Splits a pane to make room at one side of it. Returns the tree and the number of the new pane. */
function insertPane(tree, index, place) {
  return {
    tree: changePane(tree, index, () => ({ axis: axisOf(place), sizes: [0.5, 0.5], items: [PANE, PANE] })),
    index: isBefore(place) ? index : index + 1,
  };
}

const removePane = (tree, index) => changePane(tree, index, () => null);

/** The largest pane, and the side of it where a new one fits best. */
function roomiest(tree, width = 16, height = 9) {
  let best = null;
  let index = 0;
  (function walk(node, w, h) {
    if (node === PANE) {
      if (!best || w * h > best.size * 1.01) best = { size: w * h, index, place: w * 9 >= h * 16 * 0.99 ? 'right' : 'bottom' };
      index++;
      return;
    }
    const total = node.sizes.reduce((sum, share) => sum + share, 0);
    node.items.forEach((item, i) => {
      const share = node.sizes[i] / total;
      walk(item, node.axis === 'x' ? w * share : w, node.axis === 'y' ? h * share : h);
    });
  })(tree, width, height);
  return best;
}

/** The tree with room for this many panes. */
function fitTree(tree, count) {
  let fitted = tree ?? PANE;
  while (countPanes(fitted) > count) fitted = removePane(fitted, countPanes(fitted) - 1);
  while (countPanes(fitted) < count) {
    const { index, place } = roomiest(fitted);
    fitted = insertPane(fitted, index, place).tree;
  }
  return fitted;
}

/** The tree that looks like these cells, and the cells in its order. */
function treeOf(cells) {
  const order = [];
  function build(list) {
    if (list.length > 1) {
      for (const [axis, at, length] of [['y', 'y', 'height'], ['x', 'x', 'width']]) {
        const groups = [];
        let end = -Infinity;
        for (const index of list.toSorted((a, b) => cells[a][at] - cells[b][at])) {
          if (cells[index][at] >= end) groups.push([]);
          groups.at(-1).push(index);
          end = Math.max(end, cells[index][at] + cells[index][length]);
        }
        if (groups.length < 2) continue;
        const sizes = groups.map((group) => (
          Math.max(...group.map((i) => cells[i][at] + cells[i][length])) - Math.min(...group.map((i) => cells[i][at]))
        ));
        return { axis, sizes, items: groups.map(build) };
      }
    }
    order.push(list[0]);
    return PANE;
  }
  return { tree: build(cells.map((_, i) => i)), order };
}

/** Sets the sizes in the box that a divider belongs to, or makes them equal without `sizes`. */
function resizeTree(tree, key, sizes) {
  const path = key.split('.').slice(1).map(Number);
  return (function change(node, depth) {
    if (depth === path.length) return { ...node, sizes: sizes ?? node.items.map(() => 1) };
    return { ...node, items: node.items.with(path[depth], change(node.items[path[depth]], depth + 1)) };
  })(tree, 0);
}

/** The sides of a pane where you can drop another one. Elsewhere on it, the two swap places. */
const DROP_SIDES = { custom: ['left', 'right', 'top', 'bottom'], columns: ['left', 'right'], rows: ['top', 'bottom'] };

/** Where a pane goes if you drop it here: in the middle of another one, or at one of its sides. */
function dropAt(layout, cells, x, y) {
  const index = cells.findIndex((c) => c && x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height);
  if (index < 0) return null;
  const cell = cells[index];
  const [across, down] = [(x - cell.x) / cell.width, (y - cell.y) / cell.height];
  const distances = { left: across, right: 1 - across, top: down, bottom: 1 - down };
  const [place] = (DROP_SIDES[layout] ?? []).toSorted((a, b) => distances[a] - distances[b]);
  if (!place || distances[place] > 0.25) return { index, place: 'middle', box: { ...cell } };
  const box = { ...cell };
  const [at, length] = axisOf(place) === 'x' ? ['x', 'width'] : ['y', 'height'];
  box[length] = Math.round(cell[length] / 2);
  if (!isBefore(place)) box[at] += cell[length] - box[length];
  return { index, place, box };
}

/**
 * Moves the pane `from` to a place at the pane `to`. Returns the tree to use, and the old numbers of the panes in
 * their new order. Only the Custom layout changes shape; in the others the panes just change order.
 */
function movePane({ layout, tree, count, from, to, place }) {
  const numbers = Array.from({ length: count }, (_, i) => i);
  if (place === 'middle') return { tree, order: numbers.with(from, to).with(to, from) };
  const move = (order, start, end) => order.toSpliced(start, 1).toSpliced(end, 0, order[start]);
  const target = to > from ? to - 1 : to; // once the pane is taken out
  if (layout !== 'custom') return { tree, order: move(numbers, from, target + (isBefore(place) ? 0 : 1)) };
  const inserted = insertPane(removePane(tree, from), target, place);
  return { tree: inserted.tree, order: move(numbers, from, inserted.index) };
}

/** The number of the pane next to this one, at one side. Returns -1 if there is none. */
function neighbour(cells, from, side) {
  const [at, length, across, breadth] = axisOf(side) === 'x' ? ['x', 'width', 'y', 'height'] : ['y', 'height', 'x', 'width'];
  const own = cells[from];
  let best = -1;
  let bestScore = Infinity;
  cells.forEach((cell, i) => {
    if (!cell || !own || i === from) return;
    const distance = isBefore(side) ? own[at] - cell[at] - cell[length] : cell[at] - own[at] - own[length];
    const overlap = Math.min(own[across] + own[breadth], cell[across] + cell[breadth]) - Math.max(own[across], cell[across]);
    if (distance < 0 || overlap <= 0) return;
    const score = distance * 1e4 - overlap;
    if (score < bestScore) [best, bestScore] = [i, score];
  });
  return best;
}

module.exports = { countPanes, dropAt, fitTree, insertPane, movePane, neighbour, readTree, removePane, resizeTree, roomiest, treeOf };
