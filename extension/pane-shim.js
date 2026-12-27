// Injected into the page's own world, only in frames inside the grid tab. It gives each pane
// what a separate window would have: its own mute switch, full screen and pop-up blocker.
function paneShim(signInHosts) {
  const gridOrigin = location.ancestorOrigins[location.ancestorOrigins.length - 1];
  const isPane = window.parent === window.top;
  const send = (message) => window.top.postMessage({ eyeful: true, ...message }, gridOrigin);

  // Brave 159 crashes the whole pane when YouTube starts a view transition inside a frame.
  // Sites check for the feature first, so without it they just skip the animation.
  delete Document.prototype.startViewTransition;
  delete Element.prototype.startViewTransition;

  // ----- mute: the page keeps seeing the value it set; the pane's switch is applied on top -----

  const nativeMuted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted');
  const nativePlay = HTMLMediaElement.prototype.play;
  const wanted = new WeakMap(); // media element -> the muted value the page asked for
  const known = new Set(); // WeakRefs, so audio players outside the document are reachable
  let paneMuted = true; // silent until the grid answers, so a muted pane never blips

  function track(media) {
    if (wanted.has(media)) return;
    wanted.set(media, nativeMuted.get.call(media));
    known.add(new WeakRef(media));
    nativeMuted.set.call(media, paneMuted || wanted.get(media));
  }
  function allMedia() {
    document.querySelectorAll('video, audio').forEach(track);
    for (const ref of known) if (!ref.deref()) known.delete(ref);
    return [...known].map((ref) => ref.deref()).filter(Boolean);
  }
  function applyMute() {
    for (const media of allMedia()) nativeMuted.set.call(media, paneMuted || wanted.get(media));
  }

  // ----- pause: a hidden pane stops, then carries on with only what was playing -----

  let panePaused = false;
  const stopped = new Set();

  function stop(media) {
    if (media.paused) return;
    stopped.add(media);
    media.pause();
  }
  function setPaused(on) {
    if (panePaused === on) return;
    panePaused = on;
    if (on) {
      allMedia().forEach(stop);
    } else {
      for (const media of stopped) nativePlay.call(media).catch(() => {});
      stopped.clear();
    }
  }
  Object.defineProperty(HTMLMediaElement.prototype, 'muted', {
    ...nativeMuted,
    get() {
      return wanted.has(this) ? wanted.get(this) : nativeMuted.get.call(this);
    },
    set(value) {
      track(this);
      wanted.set(this, Boolean(value));
      nativeMuted.set.call(this, paneMuted || Boolean(value));
    },
  });
  HTMLMediaElement.prototype.play = function play() {
    track(this);
    return nativePlay.call(this);
  };
  for (const type of ['loadstart', 'play', 'playing']) {
    document.addEventListener(type, (e) => {
      if (!(e.target instanceof HTMLMediaElement)) return;
      track(e.target);
      if (panePaused) stop(e.target); // for example, a page that finished loading while hidden
    }, true);
  }

  // ----- full screen: fill the pane instead of the monitor -----
  //
  // An embedded player can only fill its own frame, so it asks the frame around it to enlarge
  // that frame, and so on up to the pane. Leaving full screen travels the same way.

  const nativeElement = Object.getOwnPropertyDescriptor(Document.prototype, 'fullscreenElement').get;
  const nativeExit = Document.prototype.exitFullscreen;
  let filled = null; // { element, child, style, popover }; child is the frame that asked, if any
  let autoFillUntil = 0;
  let afterNative = null; // what to fill once real full screen has closed

  // The page behind a video that fills the pane would still show its scroll bar. With the grid in
  // full screen, no page shows one. The wheel and the keyboard still scroll.
  const noScrollbars = new CSSStyleSheet();
  function updateScrollbars() {
    const scope = gridWatching ? '*' : 'html, body';
    noScrollbars.replaceSync(filled || gridWatching ? `${scope} { scrollbar-width: none !important; }` : '');
    if (!document.adoptedStyleSheets.includes(noScrollbars)) document.adoptedStyleSheets.push(noScrollbars);
  }

  function enter(element, child = null) {
    if (filled?.element === element) return;
    if (nativeElement.call(document)) {
      afterNative = () => enter(element, child); // the browser refuses until then
      return;
    }
    exit();
    filled = { element, child, style: element.getAttribute('style'), popover: element.getAttribute('popover') };
    // The top layer escapes any clipping or transforms on the ancestors.
    element.setAttribute('popover', 'manual');
    const fill = {
      position: 'fixed', inset: '0', width: '100%', height: '100%', 'max-width': 'none',
      'max-height': 'none', margin: '0', padding: '0', border: '0', background: '#000',
    };
    for (const [name, value] of Object.entries(fill)) element.style.setProperty(name, value, 'important');
    element.showPopover();
    if (!isPane) window.parent.postMessage({ eyefulFrame: 'fill' }, '*');
    announce(element);
  }

  function exit(tellParent = true) {
    afterNative = null;
    if (!filled) return;
    const { element, child, style, popover } = filled;
    filled = null;
    if (element.matches(':popover-open')) element.hidePopover();
    for (const [name, value] of [['style', style], ['popover', popover]]) {
      if (value === null) element.removeAttribute(name);
      else element.setAttribute(name, value);
    }
    child?.postMessage({ eyefulFrame: 'unfill' }, '*');
    if (tellParent && !isPane) window.parent.postMessage({ eyefulFrame: 'unfill' }, '*');
    announce(element);
  }

  function announce(element) {
    updateScrollbars();
    const target = element.isConnected ? element : document;
    for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
      target.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    }
    window.dispatchEvent(new Event('resize'));
  }

  function findFrame(source, root = document) {
    for (const element of root.querySelectorAll('*')) {
      if (element.localName === 'iframe' && element.contentWindow === source) return element;
      const inside = element.shadowRoot && findFrame(source, element.shadowRoot);
      if (inside) return inside;
    }
    return null;
  }

  window.addEventListener('message', (e) => {
    const request = e.data?.eyefulFrame;
    if (!request) return;
    e.stopImmediatePropagation();
    if (e.source === window.parent) {
      if (request === 'unfill') exit(false);
    } else if (request === 'unfill') {
      if (filled?.child === e.source) exit();
    } else if (request === 'fill') {
      const frame = findFrame(e.source);
      // The same condition the browser applies: the page must have allowed it for this frame.
      if (frame && (frame.allowFullscreen || /fullscreen/.test(frame.allow))) enter(frame, e.source);
    }
  }, true);

  // The browser ends full screen when its element or page goes away.
  window.addEventListener('pagehide', () => exit());
  const currentElement = () => {
    if (filled && !filled.element.isConnected) exit();
    return filled?.element ?? null;
  };

  function requestFullscreen() {
    const allowed = document.fullscreenEnabled
      && (navigator.userActivation.isActive || Date.now() < autoFillUntil);
    if (!allowed) return Promise.reject(new TypeError('Permissions check failed'));
    enter(this);
    return Promise.resolve();
  }
  function exitFullscreen() {
    exit();
    return Promise.resolve();
  }
  for (const name of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen']) {
    Element.prototype[name] = requestFullscreen;
  }
  for (const name of ['webkitEnterFullscreen', 'webkitEnterFullScreen']) {
    HTMLVideoElement.prototype[name] = requestFullscreen;
  }
  for (const name of ['webkitExitFullscreen', 'webkitExitFullScreen']) {
    HTMLVideoElement.prototype[name] = exitFullscreen;
  }
  for (const name of ['exitFullscreen', 'webkitExitFullscreen', 'webkitCancelFullScreen']) {
    Document.prototype[name] = exitFullscreen;
  }
  const getter = (get) => ({ configurable: true, get });
  Object.defineProperties(Document.prototype, {
    fullscreenElement: getter(currentElement),
    webkitFullscreenElement: getter(currentElement),
    webkitCurrentFullScreenElement: getter(currentElement),
    fullscreen: getter(() => Boolean(currentElement())),
    webkitIsFullScreen: getter(() => Boolean(currentElement())),
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'webkitDisplayingFullscreen', getter(function displaying() {
    return currentElement() === this;
  }));

  // The browser's own video controls bypass all of the above and take over the monitor.
  // Undo that at once and fill the pane instead.
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
    window.addEventListener(type, (e) => {
      if (!e.isTrusted) return; // announced by this script
      e.stopImmediatePropagation();
      const element = nativeElement.call(document);
      if (type !== 'fullscreenchange') return;
      if (!element) {
        const next = afterNative;
        afterNative = null;
        next?.();
      } else if (element.localName !== 'iframe') { // for an iframe, the page inside it handles this
        enter(element);
        nativeExit.call(document).catch(() => {});
      }
    }, true);
  }
  // Pressing the button again fails, because the video already fills the pane: treat it as leaving.
  window.addEventListener('fullscreenerror', (e) => {
    if (e.isTrusted && filled && e.composedPath()[0] === filled.element) exit();
  }, true);

  // ----- watch mode: press YouTube's own full screen button -----

  let fillTimer = null;
  let watching = false; // this pane has been asked to fill
  let gridWatching = false; // true in nested frames too
  let altPeeks = false; // holding Alt shows the other panes
  let altSteps = false; // Alt+Up and Alt+Down go to another pane
  let barHides = false; // the grid wants to know when the mouse is over a page, to hide its bars

  function setWatching(on) {
    if (!isPane || watching === on) return;
    watching = on;
    clearInterval(fillTimer);
    if (!on) return void exit();
    if (!/(^|\.)youtube\.com$/.test(location.hostname)) return;
    let tries = 40; // the player may still be loading
    fillTimer = setInterval(() => {
      const button = /^\/(watch|live)/.test(location.pathname) && document.querySelector('.ytp-fullscreen-button');
      if (button && !filled) {
        autoFillUntil = Date.now() + 1000; // there is no click by the user behind this one
        button.click();
      }
      if (filled || --tries === 0) clearInterval(fillTimer);
    }, 250);
  }

  // ----- pop-ups: a page can open an ad on any click, so only sign-ins and deliberate clicks pass -----

  const nativeOpen = window.open;
  const absolute = (url) => {
    try {
      return new URL(url, document.baseURI).href;
    } catch {
      return '';
    }
  };
  const isSignIn = (url) => signInHosts.includes(url && new URL(url).hostname);
  // These would replace the whole grid. The page means its own tab, which here is its pane.
  const meansTab = (target) => target === '_top' || (target === '_parent' && isPane);
  const staysHere = (target) => ['_self', '_parent'].includes(target)
    || (target && document.querySelector(`iframe[name="${CSS.escape(target)}"]`));

  window.open = function open(url = '', target = '', ...rest) {
    const address = url ? absolute(url) : '';
    const where = String(target).toLowerCase();
    if (meansTab(where)) {
      send({ type: 'navigate', url: address });
      return window;
    }
    if (staysHere(where) || isSignIn(address)) return nativeOpen.call(window, url, target, ...rest);
    send({ type: 'blocked', url: address });
    return null;
  };

  function onLink(e) {
    if (e.defaultPrevented || e.button === 2) return;
    const link = e.composedPath().find((node) => node.localName === 'a' && node.href);
    if (!link || !/^https?:/.test(link.href) || link.hasAttribute('download')) return;
    const deliberate = e.isTrusted && (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1);
    const target = (link.target || document.querySelector('base[target]')?.target || '_self').toLowerCase();
    let type;
    if (deliberate) type = 'open';
    else if (meansTab(target)) type = 'navigate';
    else if (staysHere(target) || isSignIn(link.href)) return;
    else type = 'blocked';
    e.preventDefault();
    send({ type, url: link.href });
  }
  window.addEventListener('click', onLink);
  window.addEventListener('auxclick', onLink);

  // ----- synced scrolling: the same function as in the app's pane-preload.js -----

  /** Reports how far down the page the user scrolls, from 0 to 1, and moves it to where another pane is. */
  function syncScrolling(report) {
    let on = false;
    let placed = null; // where another pane put this page, so that is not reported back
    let drivenAt = 0; // only the user's scrolling counts, not a page that moves by itself
    let inner = null; // some pages scroll a box instead of the page
    let frame = 0;
    const room = (el) => el.scrollHeight - el.clientHeight;
    const style = (el) => getComputedStyle(el).overflowY;

    function scroller() {
      const root = document.scrollingElement;
      if (root && room(root) > 1 && ![root, document.body].some((el) => el && style(el) === 'hidden')) return root;
      if (inner?.isConnected && room(inner) > 1) return inner;
      inner = null;
      let largest = (innerWidth * innerHeight) / 4;
      for (const el of document.querySelectorAll('body, body *')) {
        const size = el.clientWidth * el.clientHeight;
        if (size <= largest || room(el) <= 1 || !/auto|scroll/.test(style(el))) continue;
        largest = size;
        inner = el;
      }
      return inner;
    }

    for (const type of ['wheel', 'keydown', 'pointerdown', 'pointermove']) {
      window.addEventListener(type, (e) => { if (e.isTrusted) drivenAt = Date.now(); }, { capture: true, passive: true });
    }
    window.addEventListener('scroll', (e) => {
      if (!on || Date.now() - drivenAt > 3000) return;
      const el = scroller();
      if (!el || (e.target === document ? document.scrollingElement : e.target) !== el) return;
      if (placed !== null && Math.abs(el.scrollTop - placed) < 2) return;
      placed = null;
      drivenAt = Date.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => report(el.scrollTop / Math.max(1, room(el))));
    }, { capture: true, passive: true });

    return {
      set(value) { on = value; },
      to(position) {
        const el = scroller();
        if (!on || !el) return;
        el.scrollTo({ top: position * room(el), behavior: 'instant' });
        placed = el.scrollTop;
      },
    };
  }
  const scrolling = isPane ? syncScrolling((position) => send({ type: 'scrolled', position })) : null;

  // ----- talking to the grid -----

  window.addEventListener('message', (e) => {
    if (e.source !== window.top || e.origin !== gridOrigin || !e.data?.eyeful) return;
    e.stopImmediatePropagation();
    if (e.data.scrollTo !== undefined) return void scrolling?.to(e.data.scrollTo);
    scrolling?.set(e.data.syncScroll);
    barHides = e.data.barHides;
    altPeeks = e.data.altPeeks;
    altSteps = e.data.altSteps;
    paneMuted = e.data.muted;
    applyMute();
    setPaused(e.data.paused);
    if (gridWatching !== e.data.watching) {
      gridWatching = e.data.watching;
      updateScrollbars();
    }
    setWatching(gridWatching);
  }, true);

  const isShortcut = (e) => ['F1', 'F9'].includes(e.key)
    || (e.altKey && !e.ctrlKey && /^(Digit[1-9]|Comma|Period|Key[LMNW]|PageUp|PageDown|ArrowLeft|ArrowRight|Home)$/.test(e.code))
    || (e.altKey && !e.ctrlKey && (e.shiftKey || altSteps) && /^Arrow(Up|Down)$/.test(e.code))
    // Reload this pane, not the whole grid. Ctrl+F5 and Ctrl+Shift+R still reload everything.
    || (!e.altKey && !e.shiftKey && (e.ctrlKey ? e.code === 'KeyR' : e.key === 'F5'));
  let altSince = 0; // Alt is down on its own
  window.addEventListener('keydown', (e) => {
    if (e.repeat || !e.isTrusted) return;
    if (e.key !== 'Alt') {
      if (altSince) send({ type: 'alt', is: e.altKey ? 'other' : 'up' });
      altSince = 0;
    } else if (!e.ctrlKey && !e.shiftKey && !e.metaKey) {
      altSince = Date.now();
      send({ type: 'alt', is: 'down' });
    }
  }, true);
  window.addEventListener('keyup', (e) => {
    if (e.key !== 'Alt' || !e.isTrusted) return;
    if (altPeeks && altSince && Date.now() - altSince >= 300) e.preventDefault(); // or the browser goes to its menu
    altSince = 0;
    send({ type: 'alt', is: 'up' });
  }, true);
  window.addEventListener('keydown', (e) => {
    if (isShortcut(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) send({ type: 'key', code: e.code, shift: e.shiftKey });
    } else if (e.key === 'Escape') {
      if (filled) exit();
      else if (gridWatching) send({ type: 'leave' });
    }
  }, true);

  for (const type of ['focus', 'pointerdown']) {
    window.addEventListener(type, (e) => {
      if (e.isTrusted && (type !== 'focus' || e.target === window)) send({ type: 'focus' });
    }, true);
  }
  // Brave's own "Open link in new tab" is the user's choice, so the grid lets it through.
  window.addEventListener('contextmenu', (e) => e.isTrusted && send({ type: 'contextmenu' }), true);

  // The grid cannot see the mouse over a pane, and needs to know when to hide its top bar.
  let lastPointer = 0;
  window.addEventListener('mousemove', () => {
    if (!barHides || Date.now() - lastPointer < 200) return;
    lastPointer = Date.now();
    send({ type: 'pointer' });
  }, { capture: true, passive: true });

  const report = (e) => send({ type: 'location', url: location.href, title: document.title, loaded: !e });
  if (isPane) window.navigation?.addEventListener('currententrychange', report);
  report();

  if (isPane) {
    let title = document.title;
    const watchTitle = () => new MutationObserver(() => {
      if (document.title === title) return;
      title = document.title;
      send({ type: 'title', title });
    }).observe(document.head ?? document.documentElement, { childList: true, subtree: true, characterData: true });
    const start = () => {
      send({ type: 'title', title: title = document.title });
      watchTitle();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
}

export { paneShim };
