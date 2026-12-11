package it.costanzo.iptv.ui

actual fun allowRemoteImage(url: String): Boolean {
    val lower = url.lowercase()
    // VLCKit e Skia condividono libpng/libwebp: su iOS evitiamo quei decoder.
    return !lower.contains(".png") && !lower.contains(".webp")
}
