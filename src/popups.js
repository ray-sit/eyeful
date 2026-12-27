const { isWebUrl } = require('./address');

// Sign-in windows need to talk back to the page that opened them, so these stay real windows.
const SIGN_IN_HOSTS = [
  'accounts.google.com',
  'appleid.apple.com',
  'id.twitch.tv',
  'login.live.com',
  'login.microsoftonline.com',
  'www.facebook.com',
];

/**
 * What to do when a page tries to open something new: 'window', 'pane' or 'block'.
 * A page can open an ad on any click, so only sign-ins and Ctrl- or middle-clicks get through.
 */
function popupAction(url, disposition) {
  if (!isWebUrl(url)) return 'block';
  if (SIGN_IN_HOSTS.includes(new URL(url).hostname)) return 'window';
  return disposition === 'background-tab' ? 'pane' : 'block';
}

module.exports = { SIGN_IN_HOSTS, popupAction };
