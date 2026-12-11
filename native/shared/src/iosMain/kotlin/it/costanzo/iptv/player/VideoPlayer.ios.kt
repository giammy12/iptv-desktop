package it.costanzo.iptv.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import it.costanzo.iptv.model.Channel

@Composable
actual fun NativeVideoPlayer(
    channel: Channel,
    modifier: Modifier,
    startPositionMs: Long,
    onProgress: (Long, Long) -> Unit,
) {
    DisposableEffect(channel.url) {
        IosVlcBridge.present?.invoke(channel.url, channel.userAgent, channel.referrer)
        onDispose { IosVlcBridge.dismiss?.invoke() }
    }
    Box(modifier.fillMaxSize().background(Color.Black))
}
