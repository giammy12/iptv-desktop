package it.costanzo.iptv

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import io.ktor.client.HttpClient
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import it.costanzo.iptv.m3u.parseM3u
import it.costanzo.iptv.model.Channel
import it.costanzo.iptv.player.NativeVideoPlayer
import kotlinx.coroutines.launch

private val CostanzoColors = darkColorScheme(
    primary = Color(0xFF5D8BFF),
    onPrimary = Color(0xFF04101F),
    secondary = Color(0xFF3EE0C2),
    background = Color(0xFF06070B),
    surface = Color(0xFF0D1017),
    onBackground = Color(0xFFF4F6FB),
    onSurface = Color(0xFFF4F6FB),
)

private const val USER_AGENT =
    "Mozilla/5.0 (Linux; Android 14; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"

@Composable
fun App(initialUrl: String? = null, onPlaylistLoaded: (String) -> Unit = {}) {
    MaterialTheme(colorScheme = CostanzoColors) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            val client = remember { HttpClient { install(HttpTimeout) { requestTimeoutMillis = 30_000 } } }
            DisposableEffect(Unit) { onDispose { client.close() } }

            var channels by remember { mutableStateOf<List<Channel>>(emptyList()) }
            var loading by remember { mutableStateOf(false) }
            var error by remember { mutableStateOf("") }
            var selected by remember { mutableStateOf<Channel?>(null) }
            val scope = rememberCoroutineScope()

            fun load(url: String) {
                if (url.isBlank()) return
                scope.launch {
                    loading = true
                    error = ""
                    try {
                        val text = client.get(url.trim()) { header(HttpHeaders.UserAgent, USER_AGENT) }.bodyAsText()
                        val parsed = parseM3u(text, url.trim())
                        channels = parsed
                        selected = null
                        onPlaylistLoaded(url.trim())
                    } catch (reason: Exception) {
                        error = reason.message ?: "Impossibile caricare la lista"
                    } finally {
                        loading = false
                    }
                }
            }

            LaunchedEffect(initialUrl) {
                if (!initialUrl.isNullOrBlank() && channels.isEmpty() && !loading) load(initialUrl)
            }

            if (selected != null) {
                PlayerScreen(channel = selected!!, onClose = { selected = null })
            } else if (channels.isEmpty()) {
                ImportScreen(initialUrl = initialUrl.orEmpty(), loading = loading, error = error, onLoad = ::load)
            } else {
                LiveScreen(channels = channels, onPlay = { selected = it }, onChangeList = { channels = emptyList() })
            }
        }
    }
}

@Composable
private fun ImportScreen(initialUrl: String, loading: Boolean, error: String, onLoad: (String) -> Unit) {
    var url by remember { mutableStateOf(initialUrl) }
    Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("COSTANZO", style = MaterialTheme.typography.displayLarge, fontWeight = FontWeight.Black, color = MaterialTheme.colorScheme.primary)
            Text("IPTV", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.secondary)
            Spacer(Modifier.height(12.dp))
            Text("Incolla il link della tua lista M3U", color = Color(0xFF9AA3B5))
            OutlinedTextField(
                value = url,
                onValueChange = { url = it },
                label = { Text("Link lista M3U") },
                singleLine = true,
                modifier = Modifier.widthIn(max = 720.dp).fillMaxWidth(),
            )
            Button(onClick = { onLoad(url) }, enabled = !loading && url.isNotBlank()) {
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                else Text("Carica lista")
            }
            if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A8A))
        }
    }
}

@Composable
private fun LiveScreen(channels: List<Channel>, onPlay: (Channel) -> Unit, onChangeList: () -> Unit) {
    val groups = remember(channels) { channels.groupBy { it.group }.entries.sortedBy { it.key.lowercase() } }
    var group by remember(channels) { mutableStateOf(groups.firstOrNull()?.key.orEmpty()) }
    val visible = remember(channels, group) { channels.filter { it.group == group } }
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(group) { runCatching { firstFocus.requestFocus() } }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 720.dp
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("COSTANZO", fontWeight = FontWeight.Black, color = MaterialTheme.colorScheme.primary)
                Text(" IPTV", color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                Text("${channels.size} canali", color = Color(0xFF9AA3B5))
                Spacer(Modifier.width(16.dp))
                TextButton(onClick = onChangeList) { Text("Cambia lista") }
            }
            Row(Modifier.fillMaxSize()) {
                if (wide) {
                    LazyColumn(Modifier.width(230.dp).fillMaxSize().padding(horizontal = 12.dp)) {
                        items(groups) { entry ->
                            GroupItem(entry.key, entry.value.size, entry.key == group) { group = entry.key }
                        }
                    }
                }
                Column(Modifier.weight(1f).fillMaxSize()) {
                    if (!wide) {
                        LazyRow(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                            items(groups) { entry ->
                                GroupChip(entry.key, entry.key == group) { group = entry.key }
                                Spacer(Modifier.width(8.dp))
                            }
                        }
                    }
                    LazyColumn(Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(visible) { channel ->
                            ChannelCard(channel, if (channel == visible.firstOrNull()) Modifier.focusRequester(firstFocus) else Modifier) { onPlay(channel) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GroupItem(name: String, count: Int, selected: Boolean, onClick: () -> Unit) {
    FocusableSurface(selected = selected, onClick = onClick, modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(name, Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("$count", color = Color(0xFF9AA3B5))
        }
    }
}

@Composable
private fun GroupChip(name: String, selected: Boolean, onClick: () -> Unit) {
    FocusableSurface(selected = selected, onClick = onClick, modifier = Modifier.padding(vertical = 6.dp)) {
        Text(name, Modifier.padding(horizontal = 14.dp, vertical = 8.dp), maxLines = 1)
    }
}

@Composable
private fun ChannelCard(channel: Channel, modifier: Modifier = Modifier, onClick: () -> Unit) {
    FocusableSurface(selected = false, onClick = onClick, modifier = modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            AsyncImage(
                model = channel.logo,
                contentDescription = null,
                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)),
                contentScale = ContentScale.Fit,
            )
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(channel.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(channel.group, color = Color(0xFF9AA3B5), maxLines = 1)
            }
            Icon(Icons.Default.PlayArrow, contentDescription = null, tint = MaterialTheme.colorScheme.secondary)
        }
    }
}

@Composable
private fun FocusableSurface(
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val borderColor = when {
        focused -> Color.White
        selected -> MaterialTheme.colorScheme.primary
        else -> Color(0xFF1A2030)
    }
    Box(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .background(if (focused) Color(0xFF1C2740) else MaterialTheme.colorScheme.surface)
            .border(if (focused) 2.dp else 1.dp, borderColor, RoundedCornerShape(12.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
    ) { content() }
}

@Composable
private fun PlayerScreen(channel: Channel, onClose: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        NativeVideoPlayer(channel, Modifier.fillMaxSize())
        Row(
            Modifier.fillMaxWidth().background(Color(0xCC000000)).padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(channel.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onClose) { Text("Chiudi") }
        }
    }
}
