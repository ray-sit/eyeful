function isWebUrl(text) {
  try {
    return ['http:', 'https:'].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

/** Turns text into a URL if it looks like a web address, else null. */
function toAddress(input) {
  const text = input.trim();
  if (/^https?:\/\//i.test(text) && isWebUrl(text)) return new URL(text).href;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]\S*)?$/i.test(text)) return `http://${text}`;
  if (/^[^\s/?#:@]+\.[^\s/?#:@.]{2,}(:\d+)?([/?#]\S*)?$/.test(text) && isWebUrl(`https://${text}`)) {
    return new URL(`https://${text}`).href;
  }
  return null;
}

/** Turns address bar text into a URL: a web address if it looks like one, else a search. */
function toUrl(input) {
  const text = input.trim();
  if (!text) return null;
  return toAddress(text) ?? `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

module.exports = { isWebUrl, toAddress, toUrl };
