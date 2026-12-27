const { isWebUrl } = require('./address');
const { bare, isSearch } = require('./suggest');

const MAX_VISITED = 2000;
const MAX_SAVED = 5000;

const cleanTitle = (title) => String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
const toNumber = (value) => (Number.isFinite(value) && value > 0 ? value : 0);

/** Reads what was saved, leaving out anything that is not usable. */
function readSites(saved) {
  const list = (items) => (Array.isArray(items) ? items : []).filter((item) => typeof item?.url === 'string' && isWebUrl(item.url));
  return {
    saved: list(saved?.saved).slice(0, MAX_SAVED).map(({ url, title }) => ({ url, title: cleanTitle(title) })),
    visited: list(saved?.visited).slice(0, MAX_VISITED).map(({ url, title, visitCount, typedCount, lastVisitTime }) => ({
      url, title: cleanTitle(title), visitCount: toNumber(visitCount), typedCount: toNumber(typedCount), lastVisitTime: toNumber(lastVisitTime),
    })),
  };
}

/**
 * The address to remember for a visit, or null if it should not be. The part after # goes, as it can hold sign-in keys,
 * and so do addresses with a password in them.
 */
function visitUrl(url) {
  if (!isWebUrl(url)) return null;
  const parsed = new URL(url);
  if (parsed.username || parsed.password || isSearch(parsed)) return null;
  parsed.hash = '';
  return parsed.href;
}

/** Counts a visit. Past the limit, the pages you have not opened for longest go. */
function addVisit(visited, url, { typed = false, now = Date.now() } = {}) {
  const old = visited.find((item) => item.url === url) ?? { url, title: '', visitCount: 0, typedCount: 0 };
  const visit = { ...old, visitCount: old.visitCount + 1, typedCount: old.typedCount + (typed ? 1 : 0), lastVisitTime: now };
  return [visit, ...visited.filter((item) => item !== old)].slice(0, MAX_VISITED); // so the latest is always first
}

const titleVisit = (visited, url, title) => visited.map((item) => (item.url === url ? { ...item, title: cleanTitle(title) } : item));

const isSaved = (saved, url) => saved.some((item) => bare(item.url) === bare(url));

/** Saves a site, or removes it if it already is. */
function toggleSaved(saved, { url, title }) {
  if (isSaved(saved, url)) return saved.filter((item) => bare(item.url) !== bare(url));
  return addSaved(saved, [{ url, title }]);
}

function addSaved(saved, items) {
  const texts = new Set(saved.map((item) => bare(item.url)));
  const added = items.filter((item) => isWebUrl(item.url) && !texts.has(bare(item.url)) && texts.add(bare(item.url)));
  return [...saved, ...added.map(({ url, title }) => ({ url, title: cleanTitle(title) }))].slice(0, MAX_SAVED);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,4}));/gi, (all, decimal, hex, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? all;
  const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

/** The sites in a bookmarks file, as every browser exports it. Null if it is another kind of file. */
function readBookmarks(html) {
  if (!/^\s*<!DOCTYPE NETSCAPE-Bookmark-file-1>/i.test(html)) return null;
  return [...html.matchAll(/<A\s[^>]*?HREF="([^"]*)"[^>]*>([^<]*)</gi)]
    .map(([, url, title]) => ({ url: decode(url), title: decode(title) }))
    .filter(({ url }) => isWebUrl(url));
}

const ROW = 29; // as in style.css

/** Where the list below an address box goes: above it if there is more room. */
function listAt(box, rows, area) {
  const height = rows * ROW + 10;
  const width = Math.min(Math.max(box.width, 320), area.width - 8);
  const [below, above] = [area.height - box.y - box.height - 8, box.y - 8];
  const isAbove = below < Math.min(height, 200) && above > below;
  const shown = Math.max(0, Math.min(height, isAbove ? above : below));
  return {
    x: Math.round(Math.max(4, Math.min(box.x, area.width - width - 4))),
    y: Math.round(isAbove ? box.y - 4 - shown : box.y + box.height + 4),
    width: Math.round(width),
    height: Math.round(shown),
  };
}

module.exports = { addSaved, addVisit, listAt, readBookmarks, readSites, titleVisit, toggleSaved, visitUrl };
