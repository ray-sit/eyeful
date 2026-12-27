# Chrome Web Store listing

What to enter in the [developer dashboard](https://chrome.google.com/webstore/devconsole). Update this file when the
listing changes.

## Package

Upload `Eyeful-…-extension.zip` from the [latest release](https://github.com/ray-sit/eyeful/releases/latest). The name and
short description come from `extension/manifest.json`.

## Store listing

**Description**

```text
Two matches on at once? Three streamers live together? Watch them all in one tab.

Eyeful puts up to 16 videos, streams or web pages side by side, then makes the whole set full screen. Hear one, keep an eye on the rest, and switch with a key.

It isn't tied to one video site: if a page opens in a pane, you can watch it here. A few sites refuse.

FOR WATCHING
• Panes fit themselves to the screen, edge to edge, with no windows to arrange
• Full screen for everything at once: the bars disappear and only your videos are left
• No clashing sound: one pane plays at a time, unless you choose to hear more
• Focus: one large pane, with the others in view beside it
• Single: flick through your panes like TV channels. Hold Alt to list them all
• A video's own full screen button fills its pane, so it doesn't cover the others

FOR WORK
• Scroll two or more pages together to compare them
• Resize the panes, or build your own grid by dragging them
• Zoom each page separately, and take a screenshot of one pane or all of them

EVERY DAY
• Uses the logins already in your browser. If a site looks signed out, a setting can help
• Your panes are still there next time
• Save a set of panes as a group, and open it again any time
• Right-click a link or page to open it in Eyeful
• Pop-ups are blocked, and you can still open one if you want it

GET STARTED
Add Eyeful, click its icon, paste a link into each pane and press Full screen. It's free, with no account.

WHY IT ASKS FOR ACCESS TO ALL SITES
You choose what to open, and that could be any site. Many sites block being shown inside another page, so Eyeful removes the two headers that do this (X-Frame-Options and Content-Security-Policy), only for the panes in its own tab. Your other tabs are untouched. Those headers are a security protection, so use a normal tab for banking and other sensitive sites.

PRIVACY
Eyeful has no server, analytics or adverts. Your panes and settings stay on your computer. Text you type in an address box that isn't an address goes to Google as a search. Three extras are off until you ask for them: suggestions from your browsing history, using cookies to help sites see that you are signed in, and screenshots. Eyeful sends none of that anywhere.

Made by one person. Something not working? Tell me on the support page.

You can use Eyeful for free, at home and at work. Its source code is public: https://github.com/ray-sit/eyeful

Eyeful is not affiliated with the sites you watch in it. The pictures show Big Buck Bunny, Sintel, Tears of Steel and Caminandes: Gran Dillama, © Blender Foundation, CC BY 3.0.
```

| Field | Value |
| --- | --- |
| Category | Entertainment, or the closest one offered |
| Language | English |
| Store icon | `extension/icons/128.png` |
| Screenshots | `1-grid.png`, `2-full-screen.png`, `3-focus.png`, `4-single.png`, `5-compare.png`, in this folder and in this order |
| Small promo tile | `promo-440x280.png`, in this folder |
| Marquee promo tile | `promo-1400x560.png`, in this folder |
| Homepage URL | https://github.com/ray-sit/eyeful |
| Support URL | https://github.com/ray-sit/eyeful/issues |

## Privacy

**Single purpose**

```text
Show several web pages side by side in one tab, so that the user can watch or compare them at the same time.
```

**Permission justifications**

contextMenus

```text
Adds "Open link in Eyeful" to the right-click menu of links, with a choice of the open Eyeful tabs, and "Open this page in Eyeful" to the menu of pages, videos, tabs and the extension's icon, so the user can open them in a new pane. It also adds "New Eyeful tab" to the icon's menu.
```

declarativeNetRequestWithHostAccess

```text
Most sites send X-Frame-Options or Content-Security-Policy headers that stop them loading in a frame, so they could not be shown in a pane. One session rule removes those two headers, only for sub-frames in Eyeful's own tab. It never applies to other tabs, and is removed when the Eyeful tab closes or navigates away.
```

scripting

```text
Runs a script packaged with the extension in the frames of Eyeful's own tab. It mutes and pauses that pane's media, keeps a video's full screen inside its pane, blocks pop-ups, passes on Eyeful's keyboard shortcuts, scrolls panes together if the user turns that on, and reports the page's address and title to label the pane. No remote code is used.
```

storage

```text
Saves the user's open panes, saved groups of panes, layout, mute choices and settings on their device, so Eyeful can reopen where they left off.
```

webNavigation

```text
Detects when a page loads in one of Eyeful's panes, so the pane script can be added; when a pane opens a new tab, so pop-ups can be handled; and when the Eyeful tab goes to another page, so the header rule can be removed.
```

cookies (optional)

```text
Off by default. Browsers hide SameSite cookies from a page's own scripts when it is in a frame, so some sites look signed out in a pane. If the user turns on "Help sites see that I am signed in", Eyeful gives the page in a pane the cookies of its own site that it could read in a normal tab, and saves the changes it makes to them. HttpOnly cookies are never exposed, embedded frames get nothing, and no cookie is stored by Eyeful or sent anywhere.
```

history (optional)

```text
Off by default. If the user turns on "Suggest addresses from my browser history" in the settings and accepts the browser's prompt, Eyeful shows their most visited sites and matching addresses when they use a pane's address box. Results are shown in the browser and never saved or sent anywhere.
```

Host permissions

```text
The user chooses which sites to open in the panes, and that can be any website, so a fixed list is not possible. Access is used only for the pages in Eyeful's own tab, to let them load in a pane and to control their sound, pop-ups and full screen. The one exception is a tab the user sends to Eyeful with "Open this page in Eyeful": its address is read and the tab is muted.
```

Optional host permission `<all_urls>`, if the form asks about it

```text
Only for the Screenshot button in Work mode, because chrome.tabs.captureVisibleTab needs it. The browser asks the first time the user clicks the button. It captures Eyeful's own tab, only when the user clicks, and the picture goes to the user's clipboard or downloads. Nothing is sent anywhere.
```

**Remote code:** No.

**Data usage:** tick **Web history** and **Authentication information**. Web history, because Eyeful saves the addresses of open panes on the device and can look up the
browsing history if the user turns that on. Authentication information, because the
optional cookie setting handles login cookies. Leave the rest unticked. This is the cautious answer: none of it reaches the
developer. Read the three statements below the list, and tick them if you agree; they match how Eyeful works.

**Privacy policy URL:** https://github.com/ray-sit/eyeful/blob/main/PRIVACY.md

## Test instructions

```text
No account is needed.

1. Click the Eyeful icon. A tab opens with one pane.
2. Type an address in the pane's address box, for example https://www.wikipedia.org, and press Enter.
3. Click "Add pane" and open another site, for example https://example.com.
4. Try the Focus and Single buttons, and Columns, Rows and Custom under More, then "Full screen". Press Esc to leave.
5. On any other page, right-click a link and choose "Open link in Eyeful".
6. Optional permission: click the gear, tick "Suggest addresses from my browser history" and save. The browser asks for permission.
7. Click "Work" in the top bar. A floating panel appears: try Sync scrolling, Zoom and Screenshot. Screenshot asks for permission the first time.

Click ? in the top bar to see all the shortcuts.
```
