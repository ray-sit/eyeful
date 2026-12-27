import { expect, test } from 'bun:test';
import { pickSuggestions } from '../extension/suggest.js';

const now = Date.UTC(2026, 11, 27);
const DAY = 24 * 60 * 60 * 1000;
const visit = (url, visitCount, { typedCount = 0, days = 0, title = '' } = {}) => ({ url, visitCount, typedCount, title, lastVisitTime: now - days * DAY });
const history = [
  visit('https://www.youtube.com/', 40, { typedCount: 5, title: 'YouTube' }),
  visit('https://www.youtube.com/watch?v=1', 3, { title: 'Yellow submarine' }),
  visit('https://www.youtube.com/watch?v=2', 1, { title: 'Football highlights' }),
  visit('https://github.com/', 20, { title: 'GitHub' }),
  visit('https://github.com/ray/project', 60, { title: 'A project' }),
  visit('https://docs.google.com/document/d/1', 6, { title: 'Holiday plan' }),
  visit('https://accounts.example.com/signin?next=1', 90, { title: 'Sign in' }),
  visit('https://old.example.org/', 100, { days: 200, title: 'Old site' }),
  visit('https://www.google.com/search?q=yoga', 50, { title: 'yoga - Google Search' }),
  visit('chrome://settings/', 500),
];
const urls = (text) => pickSuggestions(history, text, { now }).map((s) => s.url);

test('starts with the main sites you use most, not single pages', () => {
  expect(urls('')).toEqual([
    'https://github.com/', 'https://www.youtube.com/', 'https://accounts.example.com/', 'https://old.example.org/', 'https://docs.google.com/',
  ]);
  expect(pickSuggestions(history, '', { now })[1]).toEqual({ url: 'https://www.youtube.com/', title: 'YouTube', text: 'youtube.com', saved: false, completes: false });
});

test('typing puts the site first and then its pages', () => {
  expect(urls('you')).toEqual(['https://www.youtube.com/', 'https://www.youtube.com/watch?v=1', 'https://www.youtube.com/watch?v=2']);
  for (const text of ['YouTube.com', 'www.you', 'https://www.youtube.com/']) expect(urls(text)[0]).toBe('https://www.youtube.com/');
  expect(urls('google')[0]).toBe('https://docs.google.com/');
  expect(urls('github.com/ray')).toEqual(['https://github.com/ray/project']);
});

test('pages are found by the words in their title', () => {
  expect(urls('plan holiday')).toEqual(['https://docs.google.com/document/d/1']);
  expect(urls('nothing like this')).toEqual([]);
});

test('only finishes the address of a site you use, from its start', () => {
  const completes = (text) => pickSuggestions(history, text, { now })[0]?.completes;
  expect(completes('you')).toBe(true);
  expect(completes('tube')).toBe(false);
  expect(completes('github.com/')).toBe(true);
  expect(completes('')).toBe(false);
  expect(pickSuggestions([visit('https://once.example/', 1)], 'once', { now })[0].completes).toBe(false);
});

test('long lists are cut short, with room for pages', () => {
  const many = Array.from({ length: 20 }, (_, i) => [visit(`https://site${i}.example/`, 5), visit(`https://site${i}.example/page`, 1)]).flat();
  expect(pickSuggestions(many, '', { now })).toHaveLength(8);
  const typed = pickSuggestions(many, 'site', { now }).map((s) => s.text.includes('/'));
  expect(typed).toEqual([false, false, false, false, false, true, true, true]);
});

test('saved sites come first, visited or not', () => {
  const saved = [{ url: 'https://new.example/', title: 'Never opened' }, { url: 'https://github.com/ray/project', title: 'A project' }];
  const pick = (text) => pickSuggestions(history, text, { now, saved });
  expect(pick('').slice(0, 3).map((s) => [s.url, s.saved])).toEqual([
    ['https://github.com/ray/project', true], ['https://new.example/', true], ['https://github.com/', false],
  ]);
  expect(pick('new')[0]).toMatchObject({ url: 'https://new.example/', saved: true, completes: true });
  expect(pick('git').map((s) => s.url)).toEqual(['https://github.com/', 'https://github.com/ray/project']);
  expect(pick('project')[0]).toMatchObject({ url: 'https://github.com/ray/project', saved: true, completes: false });
  const many = Array.from({ length: 30 }, (_, i) => ({ url: `https://saved${i}.example/`, title: '' }));
  expect(pickSuggestions(history, '', { now, saved: many }).filter((s) => s.saved)).toHaveLength(5);
  expect(pickSuggestions([], '', { now, saved: many })).toHaveLength(8);
});
