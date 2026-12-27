const { isWebUrl } = require('./address');
const { PANEL_SIDES, readSizes, readZoom } = require('./layout');
const { readTree } = require('./tree');

const MAX_NAME = 40;
const cleanName = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Reads saved groups, dropping anything that is not usable. */
function readGroups(saved) {
  const groups = [];
  for (const item of Array.isArray(saved) ? saved : []) {
    const name = cleanName(item?.name);
    const panes = (Array.isArray(item?.panes) ? item.panes : [])
      .filter((p) => p && isWebUrl(p.url))
      .map((p) => ({ url: p.url, muted: Boolean(p.muted), ...(readZoom(p.zoom) !== 1 && { zoom: p.zoom }), ...(p.synced === false && { synced: false }), ...(p.playAlong === true && { playAlong: true }) }));
    if (!name || !panes.length || groups.some((g) => sameName(g.name, name))) continue;
    groups.push({
      name,
      mode: item.mode === 'work' ? 'work' : 'media',
      layout: String(item.layout),
      side: PANEL_SIDES.includes(item.side) ? item.side : 'right',
      large: Number.isInteger(item.large) ? item.large : 0,
      sizes: readSizes(item.sizes),
      ...(readTree(item.tree) && { tree: readTree(item.tree) }),
      panes,
    });
  }
  return groups;
}

/**
 * Saves, updates, renames or deletes a group. `value` is the new name for a rename, else the open panes.
 * Returns the new list, or a message for the user.
 */
function changeGroups(groups, action, name, value) {
  const named = cleanName(action === 'rename' ? value : name);
  const index = groups.findIndex((g) => g.name === name);
  if (!named) return { error: 'Enter a name.' };
  if (action === 'save' || action === 'rename') {
    const taken = groups.some((g, i) => sameName(g.name, named) && !(action === 'rename' && i === index));
    if (taken) return { error: `There is already a group called “${named}”.` };
  }
  if ((action === 'save' || action === 'update') && !value.panes.length) return { error: 'There are no panes to save.' };
  if (action === 'save') return { groups: [...groups, { ...value, name: named }] };
  if (index < 0) return { error: 'That group no longer exists.' };
  if (action === 'update') return { groups: groups.with(index, { ...value, name }) };
  if (action === 'rename') return { groups: groups.with(index, { ...groups[index], name: named }) };
  return { groups: groups.filter((g) => g.name !== name) }; // delete
}

module.exports = { changeGroups, readGroups };
