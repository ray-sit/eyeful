import { expect, test } from 'bun:test';
import { parseCookie } from '../extension/cookies.js';

const page = 'https://example.com/shop/item?id=1';
const now = Date.parse('2026-01-01T00:00:00Z');

test('a plain cookie belongs to the folder of its page and ends with the session', () => {
  expect(parseCookie('a=1=2', page, now)).toEqual({
    url: 'https://example.com/shop', name: 'a', value: '1=2', path: '/shop', secure: false, sameSite: 'unspecified',
  });
});

test('reads the attributes in any case', () => {
  expect(parseCookie('a=1; Path=/; DOMAIN=example.com; Max-Age=60; samesite=None; Secure', page, now)).toEqual({
    url: 'https://example.com/', name: 'a', value: '1', path: '/', domain: 'example.com', secure: true,
    sameSite: 'no_restriction', expirationDate: now / 1000 + 60,
  });
});

test('a past date removes the cookie, and max-age wins over expires', () => {
  const past = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';
  expect(parseCookie(`a=; ${past}`, page, now).expirationDate).toBe(0);
  expect(parseCookie(`a=1; ${past}; max-age=5`, page, now).expirationDate).toBe(now / 1000 + 5);
});
