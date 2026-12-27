import { expect, test } from 'bun:test';
import { changeGroups, readGroups } from '../src/groups.js';

const open = { mode: 'work', layout: 'focus', large: 1, sizes: { 'focus:2:right': [0.6, 0.4] }, side: 'top', tree: { axis: 'x', sizes: [2, 1], items: ['pane', 'pane'] }, panes: [{ url: 'https://a.example/', muted: false }, { url: 'https://b.example/', muted: true, synced: false, playAlong: true }] };
const groups = changeGroups([], 'save', '  Match   day ', open).groups;

test('saves the open panes under a tidy name', () => {
  expect(groups).toEqual([{ ...open, name: 'Match day' }]);
});

test('refuses an empty name, a name in use, and saving nothing', () => {
  expect(changeGroups(groups, 'save', '  ', open).error).toBeTruthy();
  expect(changeGroups(groups, 'save', 'match day', open).error).toContain('match day');
  expect(changeGroups(groups, 'save', 'Other', { ...open, panes: [] }).error).toBeTruthy();
  expect(changeGroups(groups, 'update', 'Match day', { ...open, panes: [] }).error).toBeTruthy();
});

test('updates, renames and deletes only the named group', () => {
  const two = changeGroups(groups, 'save', 'News', open).groups;
  const changed = { ...open, layout: 'rows' };
  expect(changeGroups(two, 'update', 'News', changed).groups).toEqual([two[0], { ...changed, name: 'News' }]);
  expect(changeGroups(two, 'rename', 'News', 'news').groups[1].name).toBe('news'); // only the capitals change
  expect(changeGroups(two, 'rename', 'News', 'MATCH DAY').error).toBeTruthy();
  expect(changeGroups(two, 'delete', 'Match day').groups).toEqual([two[1]]);
  expect(changeGroups(two, 'delete', 'Gone').error).toBeTruthy();
});

test('keeps only usable groups and web addresses from a saved file', () => {
  expect(readGroups(groups)).toEqual(groups);
  expect(readGroups('nonsense')).toEqual([]);
  expect(readGroups([
    null, { name: 'x' }, { name: '', panes: open.panes },
    { name: 'Bad', panes: [{ url: 'javascript:alert(1)' }, { url: 'file:///c:/x' }] },
    { name: 'Mixed', layout: 'auto', panes: [{ url: 'javascript:1' }, { url: 'https://a.example/' }] },
  ])).toEqual([{ name: 'Mixed', mode: 'media', layout: 'auto', large: 0, sizes: {}, side: 'right', panes: [{ url: 'https://a.example/', muted: false }] }]);
});
