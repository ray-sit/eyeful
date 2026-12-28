<h1><img src="extension/icons/48.png" width="32" alt=""> Eyeful</h1>

Watch several web pages side by side, edge to edge: streams, sports, YouTube, anything with an address.
Like [Terminator](https://github.com/gnome-terminator/terminator), the Linux terminal that tiles its windows, but for browser tabs.

![Four videos playing side by side in Eyeful](docs/screenshot.png)

- Up to 16 pages at once, in a grid, columns, rows, one large pane with the rest beside it, or one at a time
- Or your own arrangement, as in Terminator: drag panes where you want them, and drag the bars between them
- A video's own full screen button fills its pane, not your whole monitor
- Choose which panes you hear, or let the sound follow the pane you are watching
- Full screen hides every bar, so only the videos are left
- Pop-ups are blocked
- Reopens your panes where you left off
- Saves sets of panes as groups, such as "Football", to open again later

![One large pane with three smaller ones beside it](docs/focus.png)

## App or extension?

On a computer there are two versions with the same controls. There is also an early [app for Android TV](tv/README.md), which is
more of a web browser for the TV.

| | Windows app | Browser extension |
| --- | --- | --- |
| Works on | Windows 10 and 11 (64-bit) | Brave and Chrome; probably other Chromium browsers too |
| Your existing logins | No, sign in again | Yes |
| Your ad blocker and other extensions | No | Depends on the extension; not tested |
| Netflix and other copy-protected video | No | Possibly; not tested |
| Sites that refuse to run inside another page | Work | A few do not |

## Media and Work modes

The switch in the top bar changes how the panes behave. A saved group remembers its mode.

| | Media | Work |
| --- | --- | --- |
| Colour | Blue | Green |
| Pane sizes | Automatic, or resizable if you turn that on in the settings | Drag the bars between panes; double-click a bar to reset it. In full screen, a bar appears when the mouse is on the edge between two panes |
| Sound | One pane at a time: new panes start muted if another has sound, and it follows the pane you are watching in Focus and Single. Turn on the speaker of any other pane to hear it too | Each pane has its own mute button, and new panes start muted |
| Work tools | | A small floating panel, described below |
| Homepage for new panes | YouTube, unless you change it | Google, unless you change it |
| Panes you cannot see | Paused, unless you turn that off in the settings | Keep running |

### Work tools

Drag the panel by its green button to move it, and click that button to shrink it. It works on the active pane.

- **Sync scrolling:** scroll one pane and the others move to the same place, in proportion. The chain at
  the top of a pane leaves it out.
- **Screenshot:** copy or save the visible part of one pane, or of all panes together. Saved pictures go to your downloads.
  The extension asks for a permission the first time. Copy-protected video may come out black.
- **Zoom:** make the page in one pane smaller or larger.

## Your own arrangement

Drag the number at the top left of a pane onto another pane. A highlight shows where it will go.

- **Auto and Focus:** the two panes swap places.
- **Columns and Rows:** the same, or drop it near the end of a pane to put it between that pane and the next.
- **Custom:** drop it at an edge to put it on that side of the other pane, or in the middle to swap them. Only this layout
  changes the shape of the grid.

Columns, Rows and Custom are under **More** in the top bar.

For example, to put one tall pane beside two others, choose **Custom**, drop the first at the left edge, then drop the third at
the bottom of the second. In Custom, a new pane takes half of the largest one, and you can always resize panes. Groups remember the arrangement.

## Several Eyeful tabs

In the extension, each Eyeful tab has its own panes, layout and mode, and your browser restores it like any other tab. So one
can play streams in Media mode while another holds pages in Work mode, in the same window or a different one. To open
another, right-click the Eyeful icon and choose **New Eyeful tab**, or open a group in a new tab from the **Groups** window.
The settings and groups are shared. You can also change the settings in your browser's extension page: **Details**, then
**Extension options**. If the extension updates or you reload it, your Eyeful tabs close for a moment and come back.
The app has one window.

## Private windows

A private window is purple and starts with only your homepage. When you close it, its panes, sign-ins and history are gone, and
it does not reopen. You can open your saved groups in it, but you cannot save groups or settings there.

- **App:** press Ctrl+Shift+N, or use **New private window** in the settings, under **Opening**.
- **Extension:** right-click the Eyeful icon and choose **New private window**. This uses your browser's own Incognito or Private
  window. The first time, you have to allow Eyeful there, and it shows you how.

It only keeps things off your computer. The sites you open, your internet provider and your network can still see your visits, and
files you download stay.

## Open a page on your TV

With [Eyeful for Android TV](tv/README.md), the extension can open pages on your TV. Connect it once: choose **Connect a TV** in the
settings, under **Opening**, and enter the address and the number that the TV shows. Then right-click a page, link or video, choose
**Open this page in Eyeful** or **Open link in Eyeful**, and then **On your TV**. It opens in a new pane there and gets the sound, and
the tab on your computer is muted. Eyeful has to be open on the TV, with **Phone and computer remote** on in its settings. The TV has its own sign-ins, so a site may ask
you to sign in there. Private windows don't have this choice, because the TV would remember the page.

## Install

Download the latest version from the [releases page](../../releases/latest).

### Windows app

1. Download `Eyeful-…-windows-x64.zip`, right-click it and choose **Extract All**.
2. Open `Eyeful.exe` in the extracted folder. Keep the folder's files together.

The app is not code signed, so Windows may warn you the first time. If you see "Windows protected your PC", choose
**More info**, then **Run anyway** if you trust this project. Smart App Control offers no such choice. If it blocks
the app, use the extension; please don't turn Smart App Control off for this.

`Eyeful.exe` shows the Electron icon in File Explorer. [This is deliberate](#how-the-app-is-packaged).

### Browser extension

1. Download `Eyeful-…-extension.zip` and extract it to a folder you will keep.
2. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the extracted folder.
4. Open Eyeful from the puzzle-piece menu.

To update, replace the folder's contents with the new version and press the reload arrow on the extension's card.
Please read [how it works](extension/README.md#how-it-works) before you use it for anything sensitive.

### Android TV app

An early version for Android TV and Google TV, best with one or two pages. Download `EyefulTV-….apk` and see
[how to install it](tv/README.md#install).

## Shortcuts

| Key | Action | App | Extension |
| --- | --- | :-: | :-: |
| F11 | Full screen on or off | ✓ | ✓ |
| Esc | Leave full screen | ✓ | ✓ |
| Mouse to the top edge | Show the top bar when it is hidden, as in full screen | ✓ | ✓ |
| Mouse to the top of a pane | Show its address bar when it is hidden, as in full screen | ✓ | ✓ |
| Hold Alt, or mouse to the left edge | See all panes in the Single view; while you hold Alt, press a number, Up or Down to switch | ✓ | ✓ |
| F9 | Switch to the Single view, or back | ✓ | ✓ |
| Alt+Shift+1 to 9 | Hear only that pane, or go back to the sound you had | ✓ | ✓ |
| Alt+M | Mute or unmute this pane | ✓ | ✓ |
| Alt+1 to 9 | Go to that pane | ✓ | ✓ |
| Alt+, and Alt+. | Previous or next pane | ✓ | ✓ |
| Alt+Up, Alt+Down | Show the previous or next pane in Single, or make it the large one in Focus. If the small panes are at the top or bottom, Alt+Left and Alt+Right do this too | ✓ | ✓ |
| Alt+Shift+Arrow | Swap this pane with the one beside it | ✓ | ✓ |
| Alt+Page Up or Page Down | Turn the page of the Focus panel | ✓ | ✓ |
| F5 or Ctrl+R | Reload this pane | ✓ | ✓ |
| Ctrl+click a link | Open it in a new pane | ✓ | ✓ |
| Alt+N, Alt+W | Add or close a pane | ✓ | ✓ |
| Alt+L | Edit the address | ✓ | ✓ |
| Alt+Left, Alt+Right | Back or forward | ✓ | ✓ |
| Alt+Home | Go to the homepage | ✓ | ✓ |
| F1 | Show the help and shortcuts | ✓ | ✓ |
| Right-click a link in any tab | **Open link in Eyeful**, then choose which Eyeful tab, a new one, or your TV if you connected it | | ✓ |
| Right-click the Eyeful icon | **New Eyeful tab** | | ✓ |
| Right-click the Eyeful icon | **New private window** | | ✓ |
| Right-click a page, its tab, or the Eyeful icon | **Open this page in Eyeful**, with the same choice | | ✓ |
| Ctrl+1 to 9 | Go to that pane | ✓ | |
| Ctrl+Tab, Ctrl+Shift+Tab | Next or previous pane | ✓ | |
| Ctrl+M | Mute or unmute this pane | ✓ | |
| Ctrl+T, Ctrl+W | Add or close a pane | ✓ | |
| Ctrl+L | Edit the address | ✓ | |
| Ctrl+D | Save this site, or remove it | ✓ | |
| Ctrl+Shift+N | Open a private window | ✓ | |
| Ctrl+Plus, Ctrl+Minus, Ctrl+0 | Zoom the page in the active pane, in Work mode | ✓ | |

## Good to know

- In Media mode, in the **Focus** and **Single** views you hear the pane you are watching. To hear another one as well, click its
  speaker or right-click its number in the top bar. It then keeps playing even when hidden. Your own mute settings return in the other views.
- **Auto** gives every pane the same size. With 3 panes, for example, that leaves room beside the last one: to fill it, turn
  on **Stretch the last row in Auto** in the settings.
- In Media mode, panes you cannot see are paused. Turn off **Pause videos you cannot see** in the settings to keep them playing.
- An amber number in the top bar means you can hear that pane. After you close a pane, **Undo** shows for a few seconds.
- **Groups** saves the open panes with their layout and muted panes. Opening a group replaces your panes; **Undo** brings
  them back. A group only changes when you use its save button.
- **Open this page in Eyeful** mutes the original tab so you don't hear it twice. A recorded video may start again.
- Extension: if a site looks signed out in a pane although you are signed in, turn on **Help sites see that I am signed in**
  in the settings and reload the pane.
- In the **Focus** view, the **Move small panes** button moves the other panes to the right, bottom, left or top. If they would get too
  small, the panel shows them in pages: use the arrows at its end, or Alt+Page Up and Alt+Page Down. In full screen, move
  the mouse to that edge of the screen to show the arrows. The settings let you choose how many panes a page has.
  In Media mode, the panes on other pages are paused too.
- In the **Single** view, hold Alt or rest the mouse at the left edge to see small live pictures of the other panes, and click one to
  switch to it. The pane in view is marked. With more than four panes you see only their names. They are at the bottom if you moved the small panes of the Focus view to the bottom or top.
- When you switch panes in Single or in full screen, the number and name of the pane show for a moment, as on a TV.
- When a page's pop-up is blocked, its pane shows "1 blocked". Click that to open the page in a new pane.
  Sign-in windows from Google, Apple, Microsoft, Facebook and Twitch still open.
- The gear in the top bar sets each mode's homepage, what opens at the start, whether the bar shows only icons or
  hides until the mouse is at the top edge, whether address bars hide in the same way, whether panes you cannot see are paused, and whether you can resize panes in Media mode.
  In the extension it can also turn on address suggestions from your browser history: first the sites you
  visit most, then matching pages as you type.
- App: the star at the top of a pane saves its site. Click an address to see your saved sites and the ones you visit most,
  or type to search them. In the settings you can import bookmarks from another browser, and turn off or clear visited sites.
- If a video stops with a decoding error in the app, start it with `--disable-accelerated-video-decode`. This uses more CPU.

## Privacy

Eyeful has no server, analytics or accounts. Your panes and settings stay on your computer: the app keeps them, with your
sign-ins, in `%APPDATA%\Eyeful`, and the extension uses your browser's extension storage. Text in the address bar that is
not an address is sent to Google as a search. If you connect a TV, the pages you choose to open there are sent to it over your own
network. The TV app keeps its panes, stars, settings and sign-ins on the TV. The pages you open follow their own privacy policies, as in any browser.
The [privacy policy](PRIVACY.md) has the details.

## Security checks

Every change is tested. The Windows app and the extension are also linted, scanned by [CodeQL](https://codeql.github.com) and
checked for packages with known vulnerabilities, and those scans run again every week. They don't cover the TV app yet. Dependabot suggests package updates, including Electron's.
These tools catch common mistakes; they are not a security audit. To report a vulnerability, see the
[security policy](SECURITY.md).

## Development

You need Windows and [Bun](https://bun.sh).

```sh
bun install
bun run start     # run the app from source
bun run test
bun run lint
bun run package   # build the app into dist/ (close Eyeful first)
bun run smoke     # check that the built app starts
bun run release   # package, and also write the release zips into release/
bun run icons     # redraw the icons after editing icon/*.svg
```

For the extension, load the `extension` folder as described above. There is no build step. For the TV app, see
[its own README](tv/README.md#build).

- `src/` is the Windows app, `extension/` is the extension and `tv/` is the TV app. `layout.js`, `address.js`, `popups.js`, `groups.js`, `tree.js`
  and some files in `src/ui/` exist in both, because an extension can only load files from its own folder. A test checks that the copies match.
- When you change a shortcut, also update the lists in `src/ui/help.html`, `extension/grid.html` and this file.

### How the app is packaged

The packager normally stamps the app's name and icon into the exe. That makes every build a program Windows has never seen,
which Smart App Control blocks. `scripts/package.js` puts Electron's own exe back, so the file has the Electron icon
while the window and taskbar show Eyeful's.

### Releasing

Finished changes go to `main` with a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md). To release them:

1. Set the new version in `package.json` (the TV app uses it too) and `extension/manifest.json`, rename **Unreleased** in the changelog to that
   version, and commit. Fixes and small changes raise the last number (0.1.1); new features raise the middle one (0.2.0).
2. Push it and wait for the **Build** and **Security** checks to pass.
3. Tag that commit and push the tag: `git tag v0.2.0`, then `git push origin v0.2.0`.

GitHub Actions then tests and packages everything, and publishes a release with the two zips, the signed TV app, their checksums and the
notes from the changelog. Signing needs the repository secrets `TV_KEYSTORE` (the PKCS12 key, in Base64) and `TV_KEYSTORE_PASSWORD`.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE), with permission to use it at work. You may use, change and share Eyeful for any
noncommercial purpose, and you and your company may use it for your work, paid or not. Selling it, or making it part of a
commercial product or service, is not allowed: open an issue to ask about a separate licence.

If you would like to contribute code, please open an issue first, so we can agree how your work may be licensed.

The Windows app includes Electron and Chromium, and the TV app includes AndroidX, Kotlin and ZXing. They have their own licences,
which are in the downloads.

The screenshots show [Big Buck Bunny](https://peach.blender.org), [Sintel](https://durian.blender.org),
[Tears of Steel](https://mango.blender.org) and [Caminandes: Gran Dillama](https://studio.blender.org/projects/caminandes-2/), © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
