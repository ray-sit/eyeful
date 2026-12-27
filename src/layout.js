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

/** Splits area into rows of `cols` cells. A short last row stretches to fill the width. */
function grid(count, area, cols, gap) {
  const rows = Math.ceil(count / cols);
  const cells = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, count - row * cols);
    const col = i % cols;
    // Round edges rather than sizes so neighbouring cells never leave a stray pixel.
    const x0 = Math.round((area.width * col) / inRow);
    const x1 = Math.round((area.width * (col + 1)) / inRow);
    const y0 = Math.round((area.height * row) / rows);
    const y1 = Math.round((area.height * (row + 1)) / rows);
    cells.push({
      x: area.x + x0,
      y: area.y + y0,
      width: x1 - x0 - (col < inRow - 1 ? gap : 0),
      height: y1 - y0 - (row < rows - 1 ? gap : 0),
    });
  }
  return cells;
}

/** mode: 'auto' | 'columns' | 'rows' | 'focus' (first pane large, the rest beside it). */
function computeLayout(mode, count, area, { gap = 0, headerHeight = 0 } = {}) {
  if (count === 0) return [];
  if (mode === 'columns') return grid(count, area, count, gap);
  if (mode === 'rows') return grid(count, area, 1, gap);
  if (mode === 'focus' && count > 1) {
    const mainWidth = Math.round(area.width * 0.75);
    const side = {
      x: area.x + mainWidth,
      y: area.y,
      width: area.width - mainWidth,
      height: area.height,
    };
    return [
      { x: area.x, y: area.y, width: mainWidth - gap, height: area.height },
      ...grid(count - 1, side, bestColumns(count - 1, side, headerHeight), gap),
    ];
  }
  return grid(count, area, bestColumns(count, area, headerHeight), gap);
}

module.exports = { computeLayout };
