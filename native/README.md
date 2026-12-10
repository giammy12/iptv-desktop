# Costanzo IPTV — native

Base ufficiale Kotlin Multiplatform + Compose Multiplatform per Android TV, telefono Android, iOS e desktop.

## Stato
- Scaffold KMP importato e ri-brandizzato (package `it.costanzo.iptv`).
- Prossime tappe: core (parser M3U/XMLTV, storage, rete), UI TV/telefono, player ExoPlayer, VOD/TMDB, iOS AVPlayer, desktop VLCJ, CI GitHub Actions.

## Build
``bash
./gradlew :androidApp:assembleDebug
./gradlew :desktopApp:run
``
