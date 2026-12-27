// Pure geometry: decides where each pane goes. No Electron imports, so it is unit-testable.

const VIDEO_RATIO = 16 / 9;

/** Column count that gives a 16:9 video the largest picture in each cell. */
function bestColumns(count, area, headerHeight) {
  let best = 1;
  let bestWidth = -1;
  for (let cols = 1; cols <= count; cols++) {
    const cellW = area.width / cols;
    const cellH = area.height / Math.ceil(count / cols) - headerHeight;
    const videoWidth = Math.min(cellW, cellH * VIDEO_RATIO);
    if (videoWidth > bestWidth) {
      bestWidth = videoWidth;
      best = cols;
    }
  }
  return best;
}

/** Where `count` neighbours start and end, evenly or as the user resized them. */
function edges(sizes, start, size, count, usual = Array(count).fill(1)) {
  const shares = sizes?.length === count ? sizes : usual;
  const total = shares.reduce((sum, share) => sum + share, 0);
  let sum = 0;
  // Round edges rather than sizes so neighbouring cells never leave a stray pixel.
  return [start, ...shares.map((share) => start + Math.round((size * (sum += share)) / total))];
}

/**
 * mode: 'auto' | 'columns' | 'rows' | 'focus' (first pane large, the rest beside it).
 * Returns the cells, and the dividers between them. `sizes` holds what moveDivider returned, by divider key.
 */
function arrange(mode, count, area, { gap = 0, headerHeight = 0, sizes = {} } = {}) {
  const cells = [];
  const dividers = [];

  /** Splits a box into neighbours along one axis, with a divider in each gap. */
  function split(box, axis, parts, key, usual) {
    const [at, length] = axis === 'x' ? ['x', 'width'] : ['y', 'height'];
    const lines = edges(sizes[key], box[at], box[length], parts, usual);
    for (let index = 1; index < parts; index++) {
      dividers.push({ key, index, axis, edges: lines, ...box, [at]: lines[index] - gap, [length]: gap });
    }
    return lines.slice(1).map((end, i) => (
      { ...box, [at]: lines[i], [length]: end - lines[i] - (i < parts - 1 ? gap : 0) }
    ));
  }

  /** Splits a box into rows of `cols` cells. A short last row stretches to fill the width. */
  function grid(box, panes, cols, key) {
    const rows = Math.ceil(panes / cols);
    split(box, 'y', rows, `${key}:${rows}x${cols}`).forEach((row, i) => {
      cells.push(...split(row, 'x', Math.min(cols, panes - i * cols), `${key}:${rows}x${cols}:${i}`));
    });
  }

  const key = `${mode}:${count}`;
  if (count === 0) return { cells, dividers };
  if (mode === 'focus' && count > 1) {
    const [main, side] = split(area, 'x', 2, `${key}:main`, [3, 1]);
    cells.push(main);
    grid(side, count - 1, bestColumns(count - 1, side, headerHeight), key);
  } else {
    grid(area, count, { columns: count, rows: 1 }[mode] ?? bestColumns(count, area, headerHeight), key);
  }
  return { cells, dividers };
}

const MIN_SIZE = { x: 160, y: 110 };

/** The new sizes of the neighbours on this divider's line, after moving it to a position. */
function moveDivider({ axis, index, edges: lines }, position) {
  const before = lines[index - 1];
  const after = lines[index + 1];
  const min = Math.min(MIN_SIZE[axis], (after - before) / 2);
  const moved = lines.with(index, Math.max(before + min, Math.min(after - min, position)));
  return moved.slice(1).map((end, i) => (end - moved[i]) / (moved.at(-1) - moved[0]));
}

/** Reads saved sizes, dropping anything that is not usable. */
function readSizes(saved) {
  return Object.fromEntries(Object.entries(saved ?? {}).filter(([, shares]) => (
    Array.isArray(shares) && shares.every((share) => Number.isFinite(share) && share > 0)
  )));
}

module.exports = { arrange, moveDivider, readSizes };
