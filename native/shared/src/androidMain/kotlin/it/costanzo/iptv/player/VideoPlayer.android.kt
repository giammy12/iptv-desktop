package it.costanzo.iptv.player

import android.util.Base64
import android.util.Log
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager
import androidx.media3.exoplayer.drm.FrameworkMediaDrm
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import it.costanzo.iptv.model.Channel

@UnstableApi
@Composable
actual fun NativeVideoPlayer(
    channel: Channel,
    modifier: Modifier,
    startPositionMs: Long,
    onProgress: (Long, Long) -> Unit,
) {
    val context = LocalContext.current
    var error by remember(channel.url) { mutableStateOf<String?>(null) }
    var ready by remember(channel.url) { mutableStateOf(false) }

    val player = remember(channel.url, startPositionMs) {
        Log.d("CostanzoPlayer", "Avvio ${channel.name} ua=${channel.userAgent} drm=${channel.licenseType} start=$startPositionMs url=${channel.url.take(120)}")
        val cookieJar = object : okhttp3.CookieJar {
            private val store = mutableMapOf<String, List<okhttp3.Cookie>>()
            override fun saveFromResponse(url: okhttp3.HttpUrl, cookies: List<okhttp3.Cookie>) {
                if (cookies.isNotEmpty()) store[url.host] = cookies
            }

            override fun loadForRequest(url: okhttp3.HttpUrl): List<okhttp3.Cookie> = store[url.host].orEmpty()
        }
        val http = OkHttpDataSource.Factory(
            okhttp3.OkHttpClient.Builder()
                .cookieJar(cookieJar)
                .connectTimeout(15, java.util.concurrent.TimeUnit.SECONDS)
                .readTimeout(25, java.util.concurrent.TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                .build(),
        )
            .setUserAgent(channel.userAgent ?: "Mozilla/5.0 (Linux; Android 14; Android TV) CostanzoIPTV/1.0")
            .setDefaultRequestProperties(headersOrEmpty(channel))
        val mediaFactory = DefaultMediaSourceFactory(http)
        if (channel.licenseType?.contains("clearkey", ignoreCase = true) == true) {
            channel.licenseKey?.let { spec ->
                clearKeyManager(spec)?.let { drm -> mediaFactory.setDrmSessionManagerProvider { drm } }
            }
        }
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(mediaFactory)
            .setLoadControl(
                DefaultLoadControl.Builder()
                    .setBufferDurationsMs(15_000, 60_000, 1_000, 2_000)
                    .build(),
            )
            .build()
            .apply {
                val mimeType = when {
                    channel.forceHls -> MimeTypes.APPLICATION_M3U8
                    channel.url.contains(".mpd", ignoreCase = true) -> MimeTypes.APPLICATION_MPD
                    channel.url.contains("m3u8", ignoreCase = true) ||
                        channel.url.contains("relinker", ignoreCase = true) -> MimeTypes.APPLICATION_M3U8
                    else -> null
                }
                val item = MediaItem.Builder().setUri(channel.url).apply {
                    mimeType?.let { setMimeType(it) }
                }.build()
                setMediaItem(item)
                if (startPositionMs > 0) seekTo(startPositionMs)
                prepare()
                playWhenReady = true
            }
    }

    LaunchedEffect(player) {
        while (true) {
            delay(5_000)
            val duration = player.duration
            if (duration > 0) onProgress(player.currentPosition.coerceAtLeast(0), duration)
        }
    }

    LaunchedEffect(ready, error) {
        if (channel.forceHls && !ready && error == null) {
            delay(25_000)
            if (!ready && error == null) {
                error = "Il contenuto non si carica: sorgente lenta o non disponibile. Riprova tra poco."
            }
        }
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_READY) ready = true
            }

            override fun onPlayerError(failure: PlaybackException) {
                Log.w("CostanzoPlayer", "Errore ${channel.name}: ${failure.errorCodeName} ${failure.message}", failure)
                error = when (failure.errorCode) {
                    PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ->
                        "Il canale non risponde in questo momento (HTTP). Potrebbe essere offline."
                    PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                    PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
                        "Controlla la connessione a internet e riprova."
                    PlaybackException.ERROR_CODE_DRM_LICENSE_ACQUISITION_FAILED,
                    PlaybackException.ERROR_CODE_DRM_PROVISIONING_FAILED,
                    PlaybackException.ERROR_CODE_DRM_UNSPECIFIED ->
                        "Canale protetto da DRM non supportato su questo dispositivo."
                    else -> "Impossibile avviare la diretta in questo momento."
                }
            }
        }
        player.addListener(listener)
        onDispose {
            val duration = player.duration
            if (duration > 0) onProgress(player.currentPosition.coerceAtLeast(0), duration)
            player.removeListener(listener)
            player.release()
        }
    }

    Box(modifier.background(Color.Black)) {
        if (error == null) {
            AndroidView(
                factory = { PlayerView(it).apply { this.player = player; useController = true; resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT; keepScreenOn = true } },
                modifier = Modifier.fillMaxSize(),
            )
        }
        if (error == null && !ready) {
            CircularProgressIndicator(
                Modifier.align(Alignment.Center).size(42.dp),
                color = Color(0xFFFF4D57),
                strokeWidth = 3.dp,
            )
        }
        error?.let { message ->
            Box(
                Modifier.fillMaxSize().background(Color(0xFF050507)),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    Modifier.widthIn(max = 560.dp).padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text("Canale non disponibile", color = Color.White, fontSize = 22.sp)
                    Text(
                        message,
                        color = Color(0xFFB9C6DE),
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        "Prova un altro canale o riapri la diretta.",
                        color = Color(0xFF8494B3),
                        fontSize = 12.sp,
                    )
                    TextButton(onClick = {
                        error = null
                        ready = false
                        player.prepare()
                    }) { Text("Riprova", color = Color(0xFFFF4D57)) }
                }
            }
        }
    }
}

private fun headersOrEmpty(channel: Channel): Map<String, String> = buildMap {
    channel.referrer?.let { put("Referer", it) }
    channel.cookie?.let { put("Cookie", it) }
    if (channel.referrer != null) put("Origin", channel.referrer.trimEnd('/'))
    put("Accept", "*/*")
}

@UnstableApi
private fun clearKeyManager(spec: String): DefaultDrmSessionManager? {
    val tokens = Regex("""["']?([0-9a-fA-F]{32})["']?""").findAll(spec)
        .map { it.groupValues[1] }
        .toList()
    if (tokens.size < 2) return null
    val kid = tokens[0].hexToBytes().base64Url()
    val key = tokens[1].hexToBytes().base64Url()
    val keySet = """{"keys":[{"kty":"oct","kid":"$kid","k":"$key"}],"type":"temporary"}"""
    return try {
        DefaultDrmSessionManager.Builder()
            .setUuidAndExoMediaDrmProvider(C.CLEARKEY_UUID) {
                FrameworkMediaDrm.newInstance(C.CLEARKEY_UUID)
            }
            .build(LocalMediaDrmCallback(keySet.encodeToByteArray()))
    } catch (failure: Throwable) {
        Log.w("CostanzoPlayer", "ClearKey non disponibile: ${failure.message}")
        null
    }
}

private fun String.hexToBytes(): ByteArray {
    val clean = if (length % 2 == 0) this else "0$this"
    return ByteArray(clean.length / 2) { index ->
        clean.substring(index * 2, index * 2 + 2).toInt(16).toByte()
    }
}

private fun ByteArray.base64Url(): String =
    Base64.encodeToString(this, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

@Composable
private fun SkipButton(label: String, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    Box(
        Modifier.clip(RoundedCornerShape(999.dp))
            .background(if (focused) Color.White else Color(0xCC050507))
            .border(1.dp, if (focused) Color.White else Color(0x66FFFFFF), RoundedCornerShape(999.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Text(
            label,
            color = if (focused) Color(0xFF050507) else Color.White,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}
