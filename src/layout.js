// Pure geometry: decides where each pane goes. No Electron imports, so it is unit-testable.

const VIDEO_RATIO = 16 / 9;
const PANEL_SIDES = ['right', 'bottom', 'left', 'top']; // where the focus layout can put the other panes
const SMALLEST = 0.75; // of the size that suits a video, before the panel gets pages instead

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
 * mode: 'auto' | 'columns' | 'rows' | 'focus' (first pane large, the rest in a panel on one side) | 'custom',
 * which needs a `tree` from tree.js.
 * Returns the cells, and the dividers between them. `sizes` holds what moveDivider returned, by divider key.
 * If the panel has more panes than fit, it shows a page of them and the cells of the others are null. `panel`
 * then says which page it is, how many panes a page has (`per`) and where its buttons go, which are `pager`
 * thick and take room from the panes unless `overlay`. `start` asks for the page with that pane, and
 * `perPage` sets the panes on a page; 0 is as many as fit. `stretch` lets a short last row fill the width.
 */
function arrange(mode, count, area, { gap = 0, grab = 0, headerHeight = 0, sizes = {}, side = 'right', start = 0, perPage = 0, pager = 0, overlay = false, stretch = false, tree = null } = {}) {
  const cells = [];
  const dividers = [];
  let panel = null;

  /** Splits a box into neighbours along one axis, with a divider in each gap, or `grab` wide over the panes if there is none. */
  function split(box, axis, parts, key, usual) {
    const [at, length] = axis === 'x' ? ['x', 'width'] : ['y', 'height'];
    const lines = edges(sizes[key], box[at], box[length], parts, usual);
    const thick = gap || grab;
    const before = gap || (axis === 'x' ? grab / 2 : grab); // not over the top of a pane, where its address bar appears
    for (let index = 1; index < parts; index++) {
      dividers.push({ key, index, axis, edges: lines, ...box, [at]: lines[index] - before, [length]: thick });
    }
    return lines.slice(1).map((end, i) => (
      { ...box, [at]: lines[i], [length]: end - lines[i] - (i < parts - 1 ? gap : 0) }
    ));
  }

  /** Splits a box into rows of `cols` cells. A short last row has cells of the same size, in the middle, or `stretch`ed. */
  function grid(box, panes, cols, key) {
    const rows = Math.ceil(panes / cols);
    split(box, 'y', rows, `${key}:${rows}x${cols}`).forEach((row, i) => {
      const parts = Math.min(cols, panes - i * cols);
      const width = Math.round((parts * (row.width + gap)) / cols - gap);
      const line = parts < cols && !stretch ? { ...row, x: row.x + Math.round((row.width - width) / 2), width } : row;
      cells.push(...split(line, 'x', parts, `${key}:${rows}x${cols}:${i}`));
    });
  }

  /** One line of panes, in pages if they would get too small. */
  function line(box, axis, panes, key) {
    const [at, length] = axis === 'x' ? ['x', 'width'] : ['y', 'height'];
    const best = (width, height) => (axis === 'x' ? (height - headerHeight) * VIDEO_RATIO : width / VIDEO_RATIO + headerHeight);
    const room = ({ width, height, [length]: size }) => (
      perPage || Math.max(1, Math.floor(size / (best(width, height) * SMALLEST)) || 1)
    );
    if (panes <= room(box)) {
      cells.push(...split(box, axis, panes, key));
      return;
    }
    const inner = { ...box, [length]: box[length] - (overlay ? 0 : pager) };
    const per = room(inner);
    const pages = Math.ceil(panes / per);
    const page = Math.max(0, Math.min(Math.floor(start / per), pages - 1));
    const before = dividers.length;
    // A last page with fewer panes keeps their size, so nothing jumps between pages.
    const places = split(inner, axis, per, `${key}:${per}`);
    dividers.splice(before + Math.min(per, panes - page * per) - 1);
    for (let i = 0; i < panes; i++) cells.push(places[i - page * per] ?? null);
    panel = { ...box, [at]: box[at] + box[length] - pager, [length]: pager, axis, page, pages, per };
  }

  /** The boxes in boxes of the Custom layout. The key of a divider is the way to its box. */
  function nest(box, node, key) {
    if (!node.items) return void cells.push(box);
    split(box, node.axis, node.items.length, key, node.sizes).forEach((part, i) => nest(part, node.items[i], `${key}.${i}`));
  }

  const key = `${mode}:${count}`;
  if (count === 0) return { cells, dividers, panel };
  if (mode === 'custom' && count > 1) {
    nest(area, tree, 'custom');
  } else if (mode === 'focus' && count > 1) {
    const axis = side === 'right' || side === 'left' ? 'x' : 'y';
    const mainFirst = side === 'right' || side === 'bottom';
    const boxes = split(area, axis, 2, `${key}:${side}`, mainFirst ? [3, 1] : [1, 3]);
    const [main, rest] = mainFirst ? boxes : boxes.reverse();
    cells.push(main);
    line(rest, axis === 'x' ? 'y' : 'x', count - 1, `${key}:${side}:panel`);
  } else {
    grid(area, count, { columns: count, rows: 1 }[mode] ?? bestColumns(count, area, headerHeight), key);
  }
  return { cells, dividers, panel };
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

const PEEK_LABEL = 26; // above each picture, as in style.css
const PEEK_GAP = 10;

/**
 * The small pictures of the other panes in the Single view, in a strip at one side. They have the shape of the page
 * and are as large as fits, up to a limit; rather a bit smaller than in a second line. Each has its label at the top.
 * With more panes than that there are only names, without pictures.
 */
const MAX_PICTURES = 4;
function peekTiles(count, area, side) {
  const isUpright = side === 'right' || side === 'left';
  const [length, depth] = isUpright ? [area.height, area.width] : [area.width, area.height];
  const hasPictures = count <= MAX_PICTURES;
  const sizes = [];
  for (let width = Math.round(Math.min(320, area.width * 0.3)); !sizes.length || width >= 96; width -= 8) {
    const tile = { width, height: hasPictures ? Math.round((width * area.height) / area.width) + PEEK_LABEL : 34 };
    const [along, across] = isUpright ? [tile.height, tile.width] : [tile.width, tile.height];
    const per = Math.max(1, Math.floor((length - PEEK_GAP) / (along + PEEK_GAP)));
    sizes.push({ tile, per, thick: Math.ceil(count / per) * (across + PEEK_GAP) + PEEK_GAP });
  }
  const fitting = sizes.filter(({ thick }) => thick <= depth * 0.45);
  const { tile, per, thick } = fitting.find((size) => size.per >= count && size.tile.width >= 180) ?? fitting[0] ?? sizes.at(-1);
  const box = isUpright
    ? { ...area, x: side === 'right' ? area.x + area.width - thick : area.x, width: thick }
    : { ...area, y: side === 'bottom' ? area.y + area.height - thick : area.y, height: thick };
  const step = (isUpright ? tile.height : tile.width) + PEEK_GAP;
  const start = Math.max(PEEK_GAP, Math.round((length - Math.min(per, count) * step + PEEK_GAP) / 2)); // centred
  const tiles = Array.from({ length: count }, (_, i) => {
    const along = start + (i % per) * step;
    const across = PEEK_GAP + Math.floor(i / per) * ((isUpright ? tile.width : tile.height) + PEEK_GAP);
    return { ...tile, x: box.x + (isUpright ? across : along), y: box.y + (isUpright ? along : across) };
  });
  return { box, tiles, hasPictures };
}

const MARGIN = 10; // around the floating tools

/** Where something floating goes. Its place is from 0 to 1 across and down the area, so it survives a resize. */
function floatAt(place, size, area) {
  const along = (start, room, share) => Math.round(start + MARGIN + Math.max(0, room - 2 * MARGIN) * share);
  return {
    x: along(area.x, area.width - size.width, place.x),
    y: along(area.y, area.height - size.height, place.y),
  };
}

/** The place that belongs to a position. */
function placeOf({ x, y }, size, area) {
  const share = (value, start, room) => Math.max(0, Math.min(1, (value - start - MARGIN) / Math.max(1, room - 2 * MARGIN)));
  return { x: share(x, area.x, area.width - size.width), y: share(y, area.y, area.height - size.height) };
}

/** Reads the saved state of the floating tools. They start at the bottom, in the middle. */
function readTools(saved) {
  const share = (value, usual) => (value >= 0 && value <= 1 ? Number(value) : usual);
  return { x: share(saved?.x, 0.5), y: share(saved?.y, 1), small: saved?.small === true };
}

const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const readZoom = (saved) => (ZOOMS.includes(saved) ? saved : 1);
/** The next size of a page, up (1) or down (-1), or back to normal (0). */
const stepZoom = (zoom, step) => (step ? ZOOMS[ZOOMS.indexOf(zoom) + Math.sign(step)] ?? zoom : 1);

module.exports = { MAX_PICTURES, PANEL_SIDES, PEEK_LABEL, arrange, floatAt, moveDivider, peekTiles, placeOf, readSizes, readTools, readZoom, stepZoom };
