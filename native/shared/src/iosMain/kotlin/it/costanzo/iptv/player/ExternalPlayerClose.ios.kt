package it.costanzo.iptv.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect

/** Ponte verso il player VLCKit scritto in Swift nell'app iOS. */
object IosVlcBridge {
    var present: ((url: String, userAgent: String?, referrer: String?) -> Unit)? = null
    var dismiss: (() -> Unit)? = null
    var onClosed: (() -> Unit)? = null
}

@Composable
actual fun HandleExternalPlayerClose(onClose: () -> Unit) {
    DisposableEffect(onClose) {
        IosVlcBridge.onClosed = onClose
        onDispose { IosVlcBridge.onClosed = null }
    }
}
