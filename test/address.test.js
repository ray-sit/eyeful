import { expect, test } from 'bun:test';
import { isWebUrl, toAddress, toUrl } from '../src/address.js';

test('addresses', () => {
  expect(toUrl('https://youtu.be/abc?t=1')).toBe('https://youtu.be/abc?t=1');
  expect(toUrl('  youtube.com/watch?v=1 ')).toBe('https://youtube.com/watch?v=1');
  expect(toUrl('localhost:3000/x')).toBe('http://localhost:3000/x');
  expect(toUrl('192.168.1.1')).toBe('http://192.168.1.1');
});

test('anything else is a search', () => {
  expect(toUrl('lofi beats')).toBe('https://www.google.com/search?q=lofi%20beats');
  expect(toUrl('javascript:alert(1)')).toStartWith('https://www.google.com/search');
  expect(toUrl('file:///C:/x.txt')).toStartWith('https://www.google.com/search');
  expect(toUrl('   ')).toBeNull();
});

test('a homepage must be an address, not a search', () => {
  expect(toAddress('twitch.tv')).toBe('https://twitch.tv/');
  expect(toAddress('lofi beats')).toBeNull();
  expect(toAddress('')).toBeNull();
});

test('only http and https count as web URLs', () => {
  expect(isWebUrl('https://a.com')).toBe(true);
  expect(isWebUrl('file:///C:/')).toBe(false);
  expect(isWebUrl('')).toBe(false);
});
