# Eyeful for TV

An early version for Android TV and Google TV (Android 8 or later). It shows up to nine web pages at once. You choose
them from a phone or a computer on the same network, in a web page that the TV serves itself: there is nothing to install there.

## Connect

- **Phone:** scan the QR code on the TV.
- **Computer:** open the address below the code, and enter the number beside it. It only works while it is on the TV.

Whoever has connected can control the TV until the app's data is cleared. The connection is not encrypted, so do not type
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
that you connect has the same one. When no panes are open, the TV shows it too: choose with the arrows and OK.

## TV remote

| Button | What it does |
| --- | --- |
| Arrows | Go to another pane |
| OK | Hear this pane. Again: only this pane, on the whole TV |
| Back | Leave the single pane, show the code beside the panes, leave Eyeful |
| Play/Pause | Play or pause the video of this pane |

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

The app is then in `app/build/outputs/apk/debug/app-debug.apk`.
