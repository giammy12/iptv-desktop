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
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import io.ktor.client.call.body
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import it.costanzo.iptv.epg.currentProgramme
import it.costanzo.iptv.epg.gunzipIfNeeded
import it.costanzo.iptv.epg.parseXmltv
import it.costanzo.iptv.epg.programmesFor
import it.costanzo.iptv.m3u.parseM3u
import it.costanzo.iptv.m3u.parseM3uEpgUrl
import it.costanzo.iptv.model.Channel
import it.costanzo.iptv.model.Programme
import it.costanzo.iptv.player.NativeVideoPlayer
import it.costanzo.iptv.util.nowMillis
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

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
private const val FAVORITES_GROUP = "__favorites"
private const val ALL_GROUP = "__all"

private val ADULT = Regex("(adult|adulti|xxx|porn|erotic|erotico|sex|private|hustler|penthouse|dorcel|18\\+)", RegexOption.IGNORE_CASE)
private fun Channel.isAdult(): Boolean = ADULT.containsMatchIn(group) || ADULT.containsMatchIn(name)

@Composable
fun App(
    initialUrl: String? = null,
    initialFavorites: Set<String> = emptySet(),
    onPlaylistLoaded: (String) -> Unit = {},
    onFavoritesChanged: (Set<String>) -> Unit = {},
) {
    MaterialTheme(colorScheme = CostanzoColors) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            val client = remember { HttpClient { install(HttpTimeout) { requestTimeoutMillis = 30_000 } } }
            DisposableEffect(Unit) { onDispose { client.close() } }

            var channels by remember { mutableStateOf<List<Channel>>(emptyList()) }
            var epg by remember { mutableStateOf<Map<String, List<Programme>>>(emptyMap()) }
            var favorites by remember { mutableStateOf(initialFavorites) }
            var loading by remember { mutableStateOf(false) }
            var error by remember { mutableStateOf("") }
            var selected by remember { mutableStateOf<Channel?>(null) }
            var now by remember { mutableStateOf(nowMillis()) }
            val scope = rememberCoroutineScope()

            LaunchedEffect(Unit) {
                while (true) {
                    delay(30_000)
                    now = nowMillis()
                }
            }

            fun toggleFavorite(id: String) {
                favorites = if (id in favorites) favorites - id else favorites + id
                onFavoritesChanged(favorites)
            }

            fun load(url: String) {
                if (url.isBlank()) return
                scope.launch {
                    loading = true
                    error = ""
                    try {
                        val text = client.get(url.trim()) { header(HttpHeaders.UserAgent, USER_AGENT) }.bodyAsText()
                        val parsed = parseM3u(text, url.trim())
                        channels = parsed
                        epg = emptyMap()
                        selected = null
                        onPlaylistLoaded(url.trim())

                        val epgUrl = parseM3uEpgUrl(text)
                        if (epgUrl != null) {
                            scope.launch {
                                runCatching {
                                    val bytes = client.get(epgUrl) { header(HttpHeaders.UserAgent, USER_AGENT) }.body<ByteArray>()
                                    val xml = gunzipIfNeeded(bytes).decodeToString()
                                    withContext(Dispatchers.Default) { parseXmltv(xml) }
                                }.onSuccess { epg = it }
                            }
                        }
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
                LiveScreen(
                    channels = channels,
                    epg = epg,
                    now = now,
                    favorites = favorites,
                    onToggleFavorite = ::toggleFavorite,
                    onPlay = { selected = it },
                    onChangeList = { channels = emptyList() },
                )
            }
        }
    }
}

@Composable
private fun ImportScreen(initialUrl: String, loading: Boolean, error: String, onLoad: (String) -> Unit) {
    var url by remember { mutableStateOf(initialUrl) }
    val loadFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { loadFocus.requestFocus() } }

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
            Button(onClick = { onLoad(url) }, enabled = !loading && url.isNotBlank(), modifier = Modifier.focusRequester(loadFocus)) {
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                else Text("Carica lista")
            }
            if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A8A))
        }
    }
}

@Composable
private fun LiveScreen(
    channels: List<Channel>,
    epg: Map<String, List<Programme>>,
    now: Long,
    favorites: Set<String>,
    onToggleFavorite: (String) -> Unit,
    onPlay: (Channel) -> Unit,
    onChangeList: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val safeChannels = remember(channels) { channels.filterNot { it.isAdult() } }
    val groups = remember(safeChannels, favorites) {
        buildList {
            if (favorites.isNotEmpty()) add(FAVORITES_GROUP to safeChannels.filter { it.id in favorites })
            add(ALL_GROUP to safeChannels)
            addAll(safeChannels.groupBy { it.group }.entries.sortedBy { it.key.lowercase() }.map { it.key to it.value })
        }
    }
    var group by remember(safeChannels, favorites) {
        mutableStateOf(groups.firstOrNull { it.first != FAVORITES_GROUP }?.first ?: groups.firstOrNull()?.first.orEmpty())
    }
    LaunchedEffect(groups) {
        if (groups.none { it.first == group }) {
            group = groups.firstOrNull { it.first != FAVORITES_GROUP }?.first ?: groups.firstOrNull()?.first.orEmpty()
        }
    }
    val visible = remember(safeChannels, group, favorites, query) {
        val normalized = query.trim().lowercase()
        when {
            normalized.isNotBlank() -> safeChannels.filter {
                it.name.lowercase().contains(normalized) || it.group.lowercase().contains(normalized)
            }
            group == FAVORITES_GROUP -> safeChannels.filter { it.id in favorites }
            group == ALL_GROUP -> safeChannels
            else -> safeChannels.filter { it.group == group }
        }
    }
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(group) { runCatching { firstFocus.requestFocus() } }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 720.dp
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("COSTANZO", fontWeight = FontWeight.Black, color = MaterialTheme.colorScheme.primary)
                Text(" IPTV", color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    placeholder = { Text("Cerca") },
                    modifier = Modifier.width(260.dp),
                )
                Spacer(Modifier.width(12.dp))
                Text("${visible.size}", color = Color(0xFF9AA3B5))
                Spacer(Modifier.width(8.dp))
                TextButton(onClick = onChangeList) { Text("Cambia lista") }
            }
            Row(Modifier.fillMaxSize()) {
                if (wide) {
                    LazyColumn(Modifier.width(230.dp).fillMaxSize().padding(horizontal = 12.dp)) {
                        items(groups) { (name, list) ->
                            GroupItem(
                                name = when (name) {
                                    FAVORITES_GROUP -> "★ Preferiti"
                                    ALL_GROUP -> "Tutte"
                                    else -> name
                                },
                                count = list.size,
                                selected = name == group,
                            ) { group = name }
                        }
                    }
                }
                Column(Modifier.weight(1f).fillMaxSize()) {
                    if (!wide) {
                        LazyRow(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                            items(groups) { (name, list) ->
                                GroupChip(
                                    name = when (name) {
                                        FAVORITES_GROUP -> "★ Preferiti"
                                        ALL_GROUP -> "Tutte"
                                        else -> name
                                    },
                                    selected = name == group,
                                ) { group = name }
                                Spacer(Modifier.width(8.dp))
                            }
                        }
                    }
                    LazyColumn(Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(visible) { channel ->
                            val current = currentProgramme(programmesFor(channel, epg), now)
                            ChannelCard(
                                channel = channel,
                                current = current?.title,
                                favorite = channel.id in favorites,
                                onToggleFavorite = { onToggleFavorite(channel.id) },
                                modifier = if (channel == visible.firstOrNull()) Modifier.focusRequester(firstFocus) else Modifier,
                            ) { onPlay(channel) }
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
private fun ChannelCard(
    channel: Channel,
    current: String?,
    favorite: Boolean,
    onToggleFavorite: () -> Unit,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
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
                Text(current ?: channel.group, color = Color(0xFF9AA3B5), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            IconButton(onClick = onToggleFavorite) {
                Icon(
                    Icons.Filled.Star,
                    contentDescription = if (favorite) "Rimuovi dai preferiti" else "Aggiungi ai preferiti",
                    tint = if (favorite) Color(0xFFFFC86B) else Color(0xFF4A5264),
                )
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
