package it.costanzo.iptv.player

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import it.costanzo.iptv.model.Channel

@Composable
expect fun NativeVideoPlayer(channel: Channel, modifier: Modifier = Modifier)
