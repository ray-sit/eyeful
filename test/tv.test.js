import { expect, test } from 'bun:test';
import { toTvAddress } from '../extension/tv.js';

test('the TV’s address can be typed in the ways people write it', () => {
  for (const text of ['192.168.1.20:8765', ' 192.168.1.20 ', 'http://192.168.1.20:8765/', 'http://192.168.1.20:8765/#key']) expect(toTvAddress(text)).toBe('192.168.1.20:8765');
  expect(toTvAddress('10.0.0.5:40123')).toBe('10.0.0.5:40123');
});

test('anything else is not taken for a TV', () => {
  for (const text of ['', 'my-tv', 'evil.example', 'https://192.168.1.20', '192.168.1', '999.1.1.1', '192.168.1.20:99999', '192.168.1.20@evil.example']) expect(toTvAddress(text)).toBeNull();
});
