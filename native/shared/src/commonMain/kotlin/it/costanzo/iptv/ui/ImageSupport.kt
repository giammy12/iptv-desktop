package it.costanzo.iptv.ui

/** Su iOS le immagini remote sono disattivate: VLCKit e Skia condividono libpng e vanno in conflitto. */
expect fun allowRemoteImage(url: String): Boolean
