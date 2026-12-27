# Security policy

## Reporting a vulnerability

Please report it privately, not in a public issue: open the
[Security tab](https://github.com/ray-sit/eyeful/security) and choose **Report a vulnerability**.

It helps to include:

- whether it affects the Windows app, the browser extension or both, and which version
- the steps to reproduce it, or a page that shows it
- what someone could do with it

Eyeful is a hobby project, so there is no guaranteed response time and no reward for reports. Please allow a reasonable
time for a fix before you publish the details.

## Supported versions

Only the [latest release](https://github.com/ray-sit/eyeful/releases/latest) gets fixes. The app does not update itself,
and neither does an extension you installed by hand, so check for new versions now and then. For the app this
matters more, because each release includes the browser engine and its security fixes.

## What to report

For example, a web page that can:

- control Eyeful, or read or change your settings
- read what is in another pane, when an ordinary browser would prevent it
- run code outside its pane, or reach files on your computer
- get the extension to remove security headers outside the Eyeful tab

## Known limits

These are how Eyeful works, so they don't need a report:

- The extension removes `X-Frame-Options` and `Content-Security-Policy` from pages inside its own tab. Without that, most
  sites refuse to load there. Use a normal tab for banking and similar.
- The app is not code signed, so Windows may warn about it. Each release includes SHA-256 checksums.

For a problem in Chromium or Electron themselves, please report it to [Chromium](https://www.chromium.org/Home/chromium-security/reporting-security-bugs/)
or [Electron](https://github.com/electron/electron/security/policy).
