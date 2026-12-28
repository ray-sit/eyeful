import { expect, test } from 'bun:test';

globalThis.chrome ??= { runtime: { getURL: (path) => `chrome-extension://eyeful/${path}` }, extension: {}, storage: {} };
const { nameOf } = await import('../extension/open-tabs.js');

const pages = (...hosts) => hosts.map((host) => ({ url: `https://${host}/page` }));

test('an open tab is named after its group or mode, and its first pages', () => {
  const groups = [{ name: 'Football' }];
  expect(nameOf({ mode: 'work', panes: pages('github.com') }, groups)).toBe('Work: github.com (1 pane)');
  expect(nameOf({ mode: 'media', panes: pages('www.youtube.com', 'twitch.tv', 'a.example', 'twitch.tv') }, groups))
    .toBe('Media: youtube.com, twitch.tv… (4 panes)');
  expect(nameOf({ mode: 'media', group: 'Football', panes: pages('twitch.tv') }, groups)).toBe('Football: twitch.tv (1 pane)');
  expect(nameOf({ mode: 'media', group: 'Deleted', panes: [] }, groups)).toBe('Media');
});
