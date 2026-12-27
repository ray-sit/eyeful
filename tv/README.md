# Eyeful for TV

An early version for Android TV and Google TV (Android 8 or later). It shows up to nine web pages at once. You choose
them from a phone or a computer on the same network, in a web page that the TV serves itself: there is nothing to install there.

## Connect

- **Phone:** scan the QR code on the TV.
- **Computer:** open the address below the code, and enter the number beside it. It only works while it is on the TV.

Whoever has connected can control the TV until the app's data is cleared. The connection is not encrypted, so do not type
passwords on a network that you share with others.

## TV remote

| Button | What it does |
| --- | --- |
| Arrows | Go to another pane |
| OK | Hear this pane. Again: only this pane, on the whole TV |
| Back | Leave the single pane, show the code, leave Eyeful |
| Play/Pause | Play or pause the video of this pane |

## Pages that misbehave

Pop-up windows never open. If a page wants to go to another site, the TV stays where it is, and the phone or computer asks
you first. Going on from a search is always allowed. There is no ad blocker yet.

## Build

You need JDK 17 and the Android SDK (platform 37). Put the SDK's folder in `local.properties` as `sdk.dir=...`, then:

```sh
./gradlew testDebugUnitTest assembleDebug
```

The app is then in `app/build/outputs/apk/debug/app-debug.apk`.
