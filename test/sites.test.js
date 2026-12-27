import { expect, test } from 'bun:test';
import { addSaved, addVisit, listAt, readBookmarks, readSites, titleVisit, toggleSaved, visitUrl } from '../src/sites.js';

test('visits are counted, the latest first, and the oldest go past the limit', () => {
  let visited = addVisit([], 'https://a.example/', { typed: true, now: 1 });
  visited = addVisit(visited, 'https://b.example/', { now: 2 });
  visited = titleVisit(addVisit(visited, 'https://a.example/', { now: 3 }), 'https://a.example/', ' A \n site ');
  expect(visited).toEqual([
    { url: 'https://a.example/', title: 'A site', visitCount: 2, typedCount: 1, lastVisitTime: 3 },
    { url: 'https://b.example/', title: '', visitCount: 1, typedCount: 0, lastVisitTime: 2 },
  ]);
  for (let i = 0; i < 2100; i++) visited = addVisit(visited, `https://site${i}.example/`, { now: 10 + i });
  expect(visited).toHaveLength(2000);
  expect(visited[0].url).toBe('https://site2099.example/');
});

test('searches, passwords and what follows # are not remembered', () => {
  expect(visitUrl('https://a.example/x?y=1#access_token=secret')).toBe('https://a.example/x?y=1');
  for (const url of ['https://me:secret@a.example/', 'https://www.google.com/search?q=private', 'about:blank', 'file:///C:/x']) expect(visitUrl(url)).toBeNull();
});

test('a site is saved once, and the star removes it again', () => {
  const saved = toggleSaved([], { url: 'https://www.youtube.com/', title: 'YouTube', muted: true });
  expect(saved).toEqual([{ url: 'https://www.youtube.com/', title: 'YouTube' }]);
  expect(addSaved(saved, [{ url: 'http://youtube.com' }, { url: 'javascript:alert(1)' }])).toEqual(saved);
  expect(toggleSaved(saved, { url: 'https://youtube.com/' })).toEqual([]);
});

test('reads the bookmarks file of a browser', () => {
  const file = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1" PERSONAL_TOOLBAR_FOLDER="true">Bar</H3>
    <DL><p>
        <DT><A HREF="https://a.example/?x=1&amp;y=2" ADD_DATE="1" ICON="data:image/png;base64,AA==">Tom &amp; Jerry &#39;live&#39; &lt;b&gt;</A>
        <DT><A HREF="javascript:alert(1)" ADD_DATE="1">Tool</A>
        <DT><A HREF="http://b.example/">B</A>
    </DL><p>
</DL><p>`;
  expect(readBookmarks(file)).toEqual([
    { url: 'https://a.example/?x=1&y=2', title: "Tom & Jerry 'live' <b>" },
    { url: 'http://b.example/', title: 'B' },
  ]);
  expect(readBookmarks('<html><a href="https://a.example/">A</a></html>')).toBeNull();
});

test('leaves out what is not usable in a saved file', () => {
  expect(readSites()).toEqual({ saved: [], visited: [] });
  expect(readSites({ saved: [{ url: 'file:///x' }, null, { url: 'https://a.example/', title: 5 }], visited: [{ url: 'https://b.example/', visitCount: 'x' }] })).toEqual({
    saved: [{ url: 'https://a.example/', title: '5' }],
    visited: [{ url: 'https://b.example/', title: '', visitCount: 0, typedCount: 0, lastVisitTime: 0 }],
  });
});

test('the list stays inside the window, above the box if there is no room below', () => {
  const area = { width: 1000, height: 800 };
  expect(listAt({ x: 150, y: 50, width: 400, height: 24 }, 4, area)).toEqual({ x: 150, y: 78, width: 400, height: 126 });
  expect(listAt({ x: 900, y: 50, width: 60, height: 24 }, 1, area)).toMatchObject({ x: 676, width: 320 });
  expect(listAt({ x: 150, y: 750, width: 400, height: 24 }, 8, area)).toEqual({ x: 150, y: 504, width: 400, height: 242 });
});
