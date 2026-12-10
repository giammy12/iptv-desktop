package it.costanzo.iptv.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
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
    Box(modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        Text("Video nativo desktop in arrivo", color = Color.White)
    }
}
