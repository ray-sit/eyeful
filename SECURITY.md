# Security policy

## Reporting a vulnerability

Please report it privately, not in a public issue: open the
[Security tab](https://github.com/ray-sit/eyeful/security) and choose **Report a vulnerability**.

It helps to include:

- whether it affects the Windows app, the browser extension or the TV app, and which version
- the steps to reproduce it, or a page that shows it
- what someone could do with it

Eyeful is a hobby project, so there is no guaranteed response time and no reward for reports. Please allow a reasonable
time for a fix before you publish the details.

## Supported versions

Only the [latest release](https://github.com/ray-sit/eyeful/releases/latest) gets fixes. The Windows and TV apps do not update themselves,
and neither does an extension you installed by hand, so check for new versions now and then. For the Windows app this
matters most, because each release includes the browser engine and its security fixes. On a TV, the browser engine is Android System
WebView, which the TV updates itself.

## What to report

For example, a web page that can:

- control Eyeful, or read or change your settings
- read what is in another pane, when an ordinary browser would prevent it
- run code outside its pane, or reach files on your computer
- get the extension to remove security headers outside the Eyeful tab
- control Eyeful on a TV, or see what is on it, without the code that the TV shows

## Known limits

These are how Eyeful works, so they don't need a report:

- The extension removes `X-Frame-Options` and `Content-Security-Policy` from pages inside its own tab. Without that, most
  sites refuse to load there. Use a normal tab for banking and similar.
- The extension's helper script runs inside the pages in its panes, so a page, or something embedded in it, can imitate
  Eyeful's shortcuts and messages. It can, for example, mute or close a pane, or open another website in one. It cannot read
  other panes, your settings or your browsing history this way.
- The optional setting **Help sites see that I am signed in** lets a page in a pane read its own site's cookies, as it could in
  a normal tab. Cookies that a site hides from scripts stay hidden. A page that gets the cookies of a different site is a
  vulnerability, so please report that.
- The connection between the TV and a phone or computer is not encrypted. Somebody who can listen in on your network could see what you
  send, and take over the remote control. You can turn the remote off in the TV's settings.
- The Windows app is not code signed, so Windows may warn about it. Each release includes SHA-256 checksums.

For a problem in Chromium or Electron themselves, please report it to [Chromium](https://www.chromium.org/Home/chromium-security/reporting-security-bugs/)
or [Electron](https://github.com/electron/electron/security/policy).
