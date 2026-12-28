# Eyeful browser extension

Shows up to 16 web pages side by side in one tab, using your normal browser logins. The
[main README](../README.md) covers installing it, the shortcuts and development.

## How it works

- Sites normally refuse to load inside another page. `grid.js` removes the two response headers that
  say so (`X-Frame-Options` and `Content-Security-Policy`), only for frames in the grid tab.
  `background.js` drops that rule when the tab closes or goes elsewhere.
- Each Eyeful tab is a session. Its id is in the tab's address, so the browser restores the right one; `sessions.js` keeps
  the last 50 closed ones.
- `pane-shim.js` runs in the panes to handle mute, pausing and pop-ups, and to keep "full screen" inside the pane.
- `layout.js`, `address.js`, `groups.js` and several others are copies of the desktop app's files; a test keeps them in step.
- In a private window, `private.js` keeps the panes only in the tab itself, because extension storage is shared with normal windows.
- `tv.js` talks to Eyeful on your TV, if you connect one.

**This has a security cost.** Those headers are among a site's own defences against malicious pages and scripts. They are
only removed inside the grid, but do your banking and similar in a normal tab.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| Read and change data on all sites | Show any site in a pane, and control its sound, pop-ups and full screen |
| Browsing history (optional) | Suggest addresses as you type. Off until you turn it on in the settings; the suggestions stay in your browser |
| Cookies (optional) | Let the page in a pane read its own login cookies, which browsers hide inside another page. Off until you turn it on. Nothing embedded in the page gets them, and cookies that sites keep from scripts stay hidden |
| All sites, as asked for screenshots (optional) | The browser requires this before an extension may take a picture of its own tab. It asks the first time you use **Screenshot** in Work mode |
| Storage | Remember your panes, groups, settings and the connection to your TV |
| Context menus | **Open link in Eyeful**, **Open this page in Eyeful**, **New Eyeful tab** and **New private window** |
| Changing network requests | Remove the two headers above, in Eyeful's own tab |
| Scripting and web navigation | Add `pane-shim.js` to a pane when its page loads, handle pop-ups, and notice when the Eyeful tab goes elsewhere |

Eyeful also uses the access to all sites to reach Eyeful on your TV, if you connect one. It then sends the address of a page to the TV
when you choose **On your TV**.

## Limits

- Some sites look signed out in a pane. The optional cookie setting helps many of them, but not a page that checks in the
  first moment after it opens.
- Some sites detect that they are inside another page and refuse to work.
- Pages visited inside a pane are not added to your browser history.
- With the browser's built-in video controls, going full screen flashes briefly before the video settles into its pane.
