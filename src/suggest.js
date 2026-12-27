const { isWebUrl } = require('./address');

const DAY = 24 * 60 * 60 * 1000;
const MAX_SITES = 5; // while typing, so that pages get some room too
const MAX_SAVED = 5; // the same for saved sites

/** An address the way people type it. */
const bare = (text) => text.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');

/** How much a page is used: often, lately, and most of all by typing its address. */
function weigh({ visitCount = 0, typedCount = 0, lastVisitTime = 0 }, now) {
  const days = (now - lastVisitTime) / DAY;
  const recency = days < 4 ? 1 : days < 14 ? 0.7 : days < 31 ? 0.5 : days < 90 ? 0.3 : 0.1;
  return (visitCount + typedCount * 4) * recency;
}

const isSearch = ({ pathname, search }) => /^\/(search|results)\b/.test(pathname) || /[?&]q=/.test(search);

/** Adds up the pages of each site. */
function groupSites(pages) {
  const sites = new Map();
  for (const page of pages) {
    const { host, origin } = page.parsed;
    const name = host.replace(/^www\./, '');
    const site = sites.get(name) ?? { name, title: '', weight: 0, visits: 0, typed: 0, best: -1, isKnown: false };
    sites.set(name, site);
    site.weight += page.weight;
    site.visits += page.visitCount ?? 0;
    site.typed += page.typedCount ?? 0;
    if (page.weight > site.best) Object.assign(site, { best: page.weight, url: `${origin}/` });
    if (page.text === name) Object.assign(site, { isKnown: true, title: page.title });
  }
  // Sites whose main page you never open are often only passed through, to sign in for example.
  for (const site of sites.values()) if (!site.isKnown && !site.typed) site.weight /= 4;
  return [...sites.values()];
}

/** How well a site matches: 3 its name starts with the text, 2 a part of its name does, 1 it is somewhere, 0 not. */
function matchSite({ name, title }, text, words) {
  if (name.startsWith(text)) return 3;
  if (name.split('.').slice(0, -1).some((part) => part.startsWith(text))) return 2;
  return words.every((word) => `${name} ${title}`.toLowerCase().includes(word)) ? 1 : 0;
}

/**
 * Picks addresses like the address bar of a browser: saved sites, the main sites you use most, then pages that match
 * the text. `completes` is set on a first one that is good enough to finish what you are typing.
 */
function pickSuggestions(history, typed, { now = Date.now(), count = 8, saved = [] } = {}) {
  const text = bare(typed).toLowerCase();
  const byWeight = (a, b) => b.weight - a.weight;
  const savedTexts = new Set(saved.map(({ url }) => bare(url)));
  const seen = new Set();
  const pages = [];
  for (const item of [...history, ...saved]) {
    if (seen.has(item.url) || !isWebUrl(item.url)) continue;
    seen.add(item.url);
    const parsed = new URL(item.url);
    const page = { ...item, title: item.title ?? '', parsed, text: bare(item.url), weight: weigh(item, now) };
    page.isSaved = savedTexts.has(page.text);
    if (page.isSaved || !isSearch(parsed)) pages.push(page);
  }
  const listed = new Set();
  const list = (items) => items
    .map(({ url, title }) => ({ url, title, text: bare(url), saved: savedTexts.has(bare(url)), completes: false }))
    .filter((item) => !listed.has(item.text) && listed.add(item.text))
    .slice(0, count);
  const sites = groupSites(pages).filter((site) => site.weight > 0 || savedTexts.has(site.name));
  const kept = pages.filter((page) => page.isSaved).toSorted(byWeight);
  if (!text) return list([...kept.slice(0, MAX_SAVED), ...sites.toSorted(byWeight), ...kept]);

  const words = text.split(/\s+/);
  const matching = sites.map((site) => ({ ...site, match: matchSite(site, text, words) }))
    .filter((site) => site.match)
    .toSorted((a, b) => b.match - a.match || byWeight(a, b));
  const found = matching.slice(0, MAX_SITES);
  const names = new Set(matching.map((site) => site.name));
  const others = pages
    .filter((page) => words.every((word) => `${page.text} ${page.title}`.toLowerCase().includes(word)))
    .map((page) => ({ ...page, starts: page.text.toLowerCase().startsWith(text) }))
    .toSorted((a, b) => b.starts - a.starts || byWeight(a, b));
  const [first] = found;
  const completes = first?.match === 3 && (first.typed > 0 || first.visits >= 3 || savedTexts.has(first.name));
  const picked = list([
    ...(completes ? [first] : []),
    ...others.filter((page) => page.isSaved).slice(0, MAX_SAVED),
    ...found,
    ...others.filter((page) => !names.has(page.text)),
  ]);
  if (completes) picked[0].completes = true;
  return picked;
}

module.exports = { bare, isSearch, pickSuggestions };
