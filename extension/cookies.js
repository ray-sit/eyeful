// Browsers hide most login cookies from the scripts of a page inside another page, though the website
// itself still receives them. Sites that check the login in a script then look signed out. If the user
// allows it, this gives the page in a pane the cookies it would see in its own tab, and no others.

/** The site's cookies that its own scripts may see; HttpOnly ones stay hidden, as in any tab. */
async function readableCookies(url) {
  const cookies = await chrome.cookies.getAll({ url });
  return cookies.filter((cookie) => !cookie.httpOnly).map(({ name, value }) => [name, value]);
}

/** Injected into the page's own world. Running it again replaces the list. */
function cookieShim(cookies) {
  if (window.__eyefulCookies) return void window.__eyefulCookies(cookies);
  const native = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  const gridOrigin = location.ancestorOrigins[location.ancestorOrigins.length - 1];
  const nameOf = (text) => text.slice(0, Math.max(0, text.indexOf('='))).trim();
  let hidden = new Map(cookies);
  Object.defineProperty(window, '__eyefulCookies', { value: (list) => { hidden = new Map(list); } });
  Object.defineProperty(Document.prototype, 'cookie', {
    ...native,
    get() {
      const own = native.get.call(this);
      if (this !== document) return own;
      const seen = new Set(own.split(';').map(nameOf));
      const added = [...hidden].filter(([name]) => !seen.has(name)).map(([name, value]) => (name ? `${name}=${value}` : value));
      return [own, ...added].filter(Boolean).join('; ');
    },
    set(text) {
      native.set.call(this, text);
      if (this !== document) return;
      const [pair, ...attributes] = String(text).split(';');
      const name = nameOf(pair);
      // The browser kept it, and there is no hidden one to change.
      if (!hidden.has(name) && native.get.call(this).split(';').map(nameOf).includes(name)) return;
      const attribute = (key) => attributes.map((a) => a.trim()).find((a) => a.toLowerCase().startsWith(`${key}=`))?.slice(key.length + 1);
      const age = attribute('max-age');
      const ended = age ? Number(age) <= 0 : Date.parse(attribute('expires')) <= Date.now();
      if (ended) hidden.delete(name);
      else hidden.set(name, pair.slice(pair.indexOf('=') + 1).trim());
      window.top.postMessage({ eyeful: true, type: 'cookie', text: String(text) }, gridOrigin);
    },
  });
}

/** Turns what a page assigned to document.cookie into the details for chrome.cookies.set. */
function parseCookie(text, pageUrl, now = Date.now()) {
  const [pair, ...rest] = text.split(';');
  const at = pair.indexOf('=');
  const attributes = new Map(rest.map((part) => {
    const [key, ...value] = part.split('=');
    return [key.trim().toLowerCase(), value.join('=').trim()];
  }));
  const page = new URL(pageUrl);
  const folder = page.pathname.slice(0, page.pathname.lastIndexOf('/')) || '/';
  const path = attributes.get('path')?.startsWith('/') ? attributes.get('path') : folder;
  const age = attributes.get('max-age');
  const expires = age ? now + Number(age) * 1000 : Date.parse(attributes.get('expires'));
  const cookie = {
    url: page.origin + path,
    name: pair.slice(0, Math.max(0, at)).trim(),
    value: pair.slice(at + 1).trim(),
    path,
    secure: attributes.has('secure'),
    sameSite: { lax: 'lax', strict: 'strict', none: 'no_restriction' }[attributes.get('samesite')?.toLowerCase()] ?? 'unspecified',
  };
  if (attributes.get('domain')) cookie.domain = attributes.get('domain');
  if (!Number.isNaN(expires)) cookie.expirationDate = expires / 1000;
  return cookie;
}

/** Saves a cookie for a page, within the limits its own scripts would have. */
async function writeCookie(text, pageUrl) {
  const cookie = parseCookie(text, pageUrl);
  const existing = await chrome.cookies.getAll({ url: cookie.url, name: cookie.name });
  if (existing.some((c) => c.httpOnly)) return; // scripts may not replace these
  await chrome.cookies.set(cookie).catch(() => {}); // the browser refuses, for example, another site's domain
}

export { cookieShim, parseCookie, readableCookies, writeCookie };
