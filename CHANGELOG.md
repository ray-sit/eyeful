# Changelog

## 0.4.0 - 2026-12-28

- Eyeful for Android TV and Google TV is now in the downloads, as an early version: `EyefulTV-….apk`. See
  [how to install it](https://github.com/ray-sit/eyeful/blob/main/tv/README.md#install).
- Extension: open a page, link or video on your TV from the right-click menu. This needs Eyeful for Android TV, which you
  connect once in the settings.

## 0.3.0 - 2026-12-28

- Private windows, which are purple and forget their panes, sign-ins and history when you close them. In the app, press
  Ctrl+Shift+N. In the extension, right-click the Eyeful icon and choose **New private window**; it uses your browser's own
  Incognito or Private window, which you have to allow once.
- A first version of Eyeful for Android TV and Google TV, with a phone or computer as the remote control. It is not in the
  downloads yet: see [tv/README.md](tv/README.md) to build it.

## 0.2.3 - 2026-12-27

- You can resize panes in full screen too, wherever you can in a window: in Custom, in Work mode, or with the setting for
  Media mode. Move the mouse to the edge between two panes, and drag the bar that appears.
- Settings has tabs, so you no longer have to scroll, and an address that needs correcting opens the right tab.
- Help is wider and shorter, with a tab for getting started and a tab for all the shortcuts.

## 0.2.2 - 2026-12-27

- The licence now lets you and your company use Eyeful at work. Selling it, or building it into a commercial product, is still
  not allowed.
- Extension: a clearer name and summary for the Chrome Web Store.

## 0.2.1 - 2026-12-27

- Security, extension: with the optional setting **Help sites see that I am signed in** on, a pane that moved to another site at
  the wrong moment could briefly show that site cookies of the one before. This affects 0.2.0 only.

## 0.2.0 - 2026-12-27

- Drag the number of a pane onto another pane to change their order. Alt+Shift+Arrow swaps panes too.
- Auto gives every pane the same size: with 3 panes, the last one is centred below the other two and no longer twice as wide.
  To fill the space instead, turn on **Stretch the last row in Auto** in the settings.
- A calmer top bar: Auto, Focus and Single, with Columns, Rows and Custom under **More**.
- Make your own grid in the new **Custom** layout: drop a pane at any edge of another one, and drag the bars to resize them.
- Media mode plays one sound at a time: a new pane starts muted if you already hear another one. The numbers in the top bar
  are amber for the panes you can hear, in place of a speaker beside each number.
- Single: hold Alt or rest the mouse at the left edge to see live pictures of the other panes, and click one to switch to it. The
  pane in view is marked in the same list. With more than four panes, it shows only their names.
  Alt+Up and Alt+Down go through them, and in Focus make another pane the large one. With the small panes at the top or
  bottom, Alt+Left and Alt+Right do so too.
- When you switch panes in Single or in full screen, the pane's number and name show for a moment, like a channel on a TV.
- Going from Focus to Single keeps the large pane in view, not the pane you last clicked or added.
- In Focus and Single you can also turn on the sound of other panes, with their speaker or by right-clicking their number.
- Undo also opens a pane again after you close it.
- Closing the pane you were listening to no longer leaves silence.
- Focus enlarges the pane you are using. Before, it could pick another one after you had clicked in a page.
- A tidier top bar and settings: the text on buttons goes away in steps when space is short, **Pause hidden** moved to the
  settings, and the settings have headings. Help starts with a few plain instructions.
- Without panes, you can open a saved group with one click.
- The Close button of a very narrow pane is always visible.
- Alt+N, Alt+W and Alt+L add a pane, close it, or edit its address. In the extension, Alt+Left, Alt+Right and Alt+Home now act
  on the active pane.
- Full screen: move the mouse to the top of a pane to show its address bar.
- Two settings hide the top bar and the panes' address bars until the mouse is at the top edge, in a normal window too.
- Focus view: the other panes can be on the right, bottom, left or top, and are shown in pages when there are too many to fit.
  A setting chooses how many each page has.
- Work mode: a floating panel with tools. **Sync scrolling** moves every pane to the same place in its page as you scroll one
  of them, with a button to leave a pane out, **Screenshot** copies or saves one pane or all of them, and **Zoom** changes the size of the page in one pane.
- App: save sites with the star in the address bar (Ctrl+D), and get suggestions from them and from the sites you visit most.
  The settings can import bookmarks from another browser, and turn off or clear visited sites.
- Extension: address suggestions work like the browser's own. They start with the sites you visit most, put main sites before
  single pages, and finish the address of a site you use as you type.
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
