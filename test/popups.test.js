import { expect, test } from 'bun:test';
import { popupAction } from '../src/popups.js';

test('pop-ups and new tabs opened by a page are blocked', () => {
  expect(popupAction('https://ads.example/', 'foreground-tab')).toBe('block');
  expect(popupAction('https://ads.example/', 'new-window')).toBe('block');
  expect(popupAction('about:blank', 'new-window')).toBe('block');
  expect(popupAction('https://accounts.google.com.ads.example/', 'new-window')).toBe('block');
});

test('sign-in windows and deliberate Ctrl- or middle-clicks get through', () => {
  expect(popupAction('https://accounts.google.com/o/oauth2/auth', 'new-window')).toBe('window');
  expect(popupAction('https://example.com/video', 'background-tab')).toBe('pane');
});
