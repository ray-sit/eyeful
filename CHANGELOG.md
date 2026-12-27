# Changelog

## Unreleased

- Full screen: move the mouse to the top of a pane to show its address bar.
- Two settings hide the top bar and the panes' address bars until the mouse is at the top edge, in a normal window too.
- Focus view: the other panes can be on the right, bottom, left or top, and are shown in pages when there are too many to fit.
  A setting chooses how many each page has.
- Work mode: a floating panel with tools. **Sync scrolling** moves every pane to the same place in its page as you scroll one
  of them, **Screenshot** copies or saves one pane or all of them, and **Zoom** changes the size of the page in one pane.
- Extension: an optional setting, **Help sites see that I am signed in**, for sites that look signed out in a pane.
- Extension: open several Eyeful tabs, each with its own panes, layout and mode. The browser restores them after a restart.
- Work mode: drag the bars between panes to resize them, new panes start muted, and hidden pages keep running. Switch between
  Media and Work in the top bar. A setting allows resizing in Media mode too. Each mode has its own homepage
  and colour: blue for Media, green for Work.
- Extension: with an Eyeful tab open, the right-click menu lets you choose which Eyeful tab gets a link or page, or a new one.
- Extension: the settings are also on the browser's own options page for Eyeful.
- Extension: all Eyeful tabs come back after the extension updates or is reloaded, not only the last one.
- Groups: save the open panes under a name, and open them again later. Undo brings back the panes a group replaced.
- Extension: right-click a page, its tab or the Eyeful icon and choose **Open this page in Eyeful**. The original tab is muted.

## 0.1.2 - 2026-12-27

- Extension: the large icon has clear space around it, as the Chrome Web Store asks.
- Added a [privacy policy](https://github.com/ray-sit/eyeful/blob/main/PRIVACY.md).

## 0.1.1 - 2026-12-27

- Extension: F5 and Ctrl+R reload only the active pane. Ctrl+F5 still reloads the whole grid.
- Extension: reading your browser history is now optional. To get address suggestions from it, turn them on in the settings.
- Clicking a pane's address box makes that pane the active one, so shortcuts act on it.
- Extension: only website addresses can be opened in a pane, whichever way they get there.
- Every change is now linted and scanned for vulnerabilities.
- The extension is now tested in Chrome as well as Brave.

## 0.1.0 - 2026-12-27

- First public version.
