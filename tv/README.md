# Eyeful for TV

An early version for Android TV and Google TV (Android 8 or later). It shows up to nine web pages at once. You choose
them with the TV remote, or from a phone or a computer on the same network, in a web page that the TV serves itself: there is nothing to
install there.

It works best as a web browser for the TV, with one or two pages. Most TVs are much slower than a computer, so several videos at once
may stutter, and some sites don't play in it at all. To watch many videos on a TV, connect a computer with an HDMI cable
and use Eyeful for Windows or the browser extension.

## Install

You need a TV or TV box with Android 8 or later. It does not work on Fire TV models with Vega OS.

1. Get `EyefulTV-….apk` from the [releases page](https://github.com/ray-sit/eyeful/releases/latest) onto the TV, for example with a
   USB stick or your cloud storage.
2. Open it with a file manager app on the TV. Android asks you to let that app install unknown apps: allow it, then choose **Install**.
3. Turn that permission off again.

To update, install the newer file the same way. Your stars and groups stay. If you had a test build that you
or someone else made, uninstall it first.

## Connect

The code, an address and a number are on the start screen. When pages are open, press Back to see them in the menu.

- **Phone:** scan the QR code on the TV.
- **Computer:** open the address, and enter the number. The number only works while it is on the TV.
- **Browser extension:** choose **Connect a TV** in its settings and enter the same address and number. Then you can right-click a page,
  link or video on the computer and open it on the TV.

Whoever has connected can control the TV until you disconnect them in the settings. The connection is not encrypted, so do not type
passwords on a network that you share with others.

## The remote page

Choose a pane, then use the buttons for it. In Focus and Single, **Previous** and **Next** go
through the panes, and so do a swipe on the map and the left and right arrow keys. **Use page** (on a phone) is a touchpad for the page itself. On a computer you
click, scroll and type in the picture of the TV: the first click on a pane chooses it, and the next ones go to the page.
**TV picture** shows what is on the TV instead of the map: at the top on a phone, and under the map on a computer.
Sites open in their desktop version; **More** has a switch to the phone version for each pane.

## Starred sites and groups

The star on a pane keeps its site. **Saved** lists what you starred, and keeps all open panes with their layout as a group.
Opening a group replaces what is on the TV, and **Undo** brings that back. The TV keeps the list, so every phone and computer
that you connect has the same one. When no panes are open, the TV shows it too: choose with the arrows and OK,
and hold OK on one to remove it.

## TV remote

| Button | What it does |
| --- | --- |
| Arrows | Go to another pane |
| OK | Only this pane, on the whole TV, with its sound. Again: all panes |
| Back | Stop the pointer, leave the single pane, or open the menu |
| Play/Pause | Play or pause the video of this pane |

You can do without a phone. The start screen has your groups, your starred sites and a few suggestions, and **Search or type an address** opens the TV's own keyboard.
The menu adds a site, changes the layout, saves a group, and has the choices for the pane you are on. **Use this page** gives you
a pointer: the arrows move it, OK clicks, and at the top or bottom edge the page scrolls. Back stops it. If you add a site that
is not there for one video, the pointer starts by itself. After opening a group, the menu can bring back the previous panes for
ten minutes. The menu also has the code for a phone.

## Settings

In the menu and on the start screen:

- **When Eyeful opens:** the last session, the start screen, or one of your groups.
- **Suggested sites:** which ones the start screen has, besides those you starred. In Australia the list has
  the local channels too.
- **Fill panes with the video:** a page that is there for one video shows only that video. For one pane you change it with
  **Show the whole page**, for example to press something on the page.
- **Always start in private mode.**
- **Phone and computer remote:** when this is off, nothing on your network can reach Eyeful, and the code is not shown. The TV
  remote still does everything on the TV.
- **Disconnect all phones and computers:** they need the code again.

## Private mode

It starts empty and signed out, and everything on the TV turns purple. When you leave Eyeful, press Home or end private mode,
its panes and cookies are gone, and your other panes come back. If the TV is switched off in the middle, what is left of it is
removed the next time Eyeful opens. Only what you star or save as a group is kept. A phone or computer that is connected still
sees what is open, and websites and your internet provider see your visits as always. It needs a recent Android System WebView.

## Pages that misbehave

Pop-up windows never open. If a page wants to go to another site, the TV stays where it is, and the phone or computer asks
you first. A page that can't be reached says so, and has a **Try again** button. Going on from a search is always allowed. There is no ad blocker yet.

Some sites want you to sign in first. YouTube does this on some networks, for example with a VPN, and Google does not accept
sign-ins from inside apps like this one.

## Build

You need JDK 17 and the Android SDK (platform 37). Put the SDK's folder in `local.properties` as `sdk.dir=...`, then:

```sh
./gradlew testDebugUnitTest assembleDebug
```

The test app is then in `app/build/outputs/apk/debug/app-debug.apk`. It has another key than the one on the releases page, so uninstall
one before you install the other. GitHub builds and signs the released app: see [Releasing](../README.md#releasing).
