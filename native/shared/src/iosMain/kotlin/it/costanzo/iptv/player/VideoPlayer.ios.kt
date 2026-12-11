@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package it.costanzo.iptv.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.UIKitView
import it.costanzo.iptv.model.Channel
import platform.AVFoundation.AVPlayer
import platform.AVFoundation.AVPlayerItem
import platform.AVFoundation.AVURLAsset
import platform.AVFoundation.addPeriodicTimeObserverForInterval
import platform.AVFoundation.currentItem
import platform.AVFoundation.currentTime
import platform.AVFoundation.duration
import platform.AVFoundation.pause
import platform.AVFoundation.play
import platform.AVFoundation.removeTimeObserver
import platform.AVFoundation.seekToTime
import platform.AVKit.AVPlayerViewController
import platform.CoreMedia.CMTimeGetSeconds
import platform.CoreMedia.CMTimeMakeWithSeconds
import platform.Foundation.NSURL
import platform.UIKit.UIColor
import platform.UIKit.UIApplication

private class IosVideoPlayer(
    channel: Channel,
    startPositionMs: Long,
    private val onProgress: (Long, Long) -> Unit,
) {
    val controller = AVPlayerViewController()
    private val player: AVPlayer
    private var timeObserver: Any? = null

    init {
        val nsUrl = NSURL.URLWithString(channel.url)
        val headers = buildMap<String, String> {
            put(
                "User-Agent",
                channel.userAgent
                    ?: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            )
            channel.referrer?.let { put("Referer", it) }
            channel.cookie?.let { put("Cookie", it) }
        }
        val options = mapOf<Any?, Any?>("AVURLAssetHTTPHeaderFieldsKey" to headers)
        val asset = AVURLAsset.URLAssetWithURL(nsUrl!!, options)
        val item = AVPlayerItem.playerItemWithAsset(asset)
        player = AVPlayer.playerWithPlayerItem(item)
        controller.player = player
        controller.showsPlaybackControls = true
        controller.view.backgroundColor = UIColor.blackColor
        UIApplication.sharedApplication.idleTimerDisabled = true

        if (startPositionMs > 0) {
            player.seekToTime(CMTimeMakeWithSeconds(startPositionMs / 1000.0, 1))
        }
        reportProgress()
        timeObserver = player.addPeriodicTimeObserverForInterval(CMTimeMakeWithSeconds(5.0, 1), null) {
            reportProgress()
        }
        player.play()
    }

    private fun reportProgress() {
        val durationValue = player.currentItem?.duration ?: return
        val duration = CMTimeGetSeconds(durationValue)
        val position = CMTimeGetSeconds(player.currentTime())
        if (duration.isFinite() && duration > 0 && position.isFinite() && position >= 0) {
            onProgress((position * 1000L).toLong(), (duration * 1000L).toLong())
        }
    }

    fun release() {
        reportProgress()
        timeObserver?.let { player.removeTimeObserver(it) }
        timeObserver = null
        player.pause()
        controller.player = null
        controller.view.removeFromSuperview()
        UIApplication.sharedApplication.idleTimerDisabled = false
    }
}

@Composable
actual fun NativeVideoPlayer(
    channel: Channel,
    modifier: Modifier,
    startPositionMs: Long,
    onProgress: (Long, Long) -> Unit,
) {
    val holder = remember(channel.url, startPositionMs) {
        IosVideoPlayer(channel, startPositionMs, onProgress)
    }
    DisposableEffect(holder) {
        onDispose { holder.release() }
    }
    Box(modifier.fillMaxSize().background(Color.Black)) {
        UIKitView(
            factory = { holder.controller.view },
            modifier = Modifier.fillMaxSize(),
        )
    }
}
