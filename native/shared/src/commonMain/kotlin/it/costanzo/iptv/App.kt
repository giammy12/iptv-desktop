package it.costanzo.iptv

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.items as lazyItems
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Tv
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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

private val Ink = Color(0xFF05070C)
private val Panel = Color(0xFF0B101B)
private val Panel2 = Color(0xFF121A2A)
private val Line = Color(0xFF1D2638)
private val TextMain = Color(0xFFF4F7FE)
private val TextMuted = Color(0xFF98A5C0)
private val Blue = Color(0xFF6D9BFF)
private val Teal = Color(0xFF3EE0C2)
private val Gold = Color(0xFFFFC86B)
private val LiveRed = Color(0xFFFF3B4E)

private val CostanzoColors = darkColorScheme(
    primary = Blue,
    onPrimary = Color(0xFF04101F),
    secondary = Teal,
    background = Ink,
    surface = Panel,
    onBackground = TextMain,
    onSurface = TextMain,
    outline = Line,
)

private const val USER_AGENT =
    "Mozilla/5.0 (Linux; Android 14; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
private const val ALL_GROUP = "__all"
private const val EVENT_GROUP = "__events"
private const val FAVORITES_GROUP = "__favorites"
private const val FAVORITE_LABEL = "★ Preferiti"
private val ADULT = Regex("(adult|adulti|xxx|porn|erotic|erotico|sex|private|hustler|penthouse|dorcel|18\\+)", RegexOption.IGNORE_CASE)
private val EVENT_NAME = Regex("(^|\\s)(vs|contro)(\\s|$)", RegexOption.IGNORE_CASE)

private enum class Tab { HOME, LIVE, MOVIES, SERIES, SEARCH, LIST }

private data class NavItem(val tab: Tab, val label: String, val icon: ImageVector)

private val NAV_ITEMS = listOf(
    NavItem(Tab.HOME, "Home", Icons.Default.Home),
    NavItem(Tab.LIVE, "Dirette", Icons.Default.LiveTv),
    NavItem(Tab.MOVIES, "Film", Icons.Default.Movie),
    NavItem(Tab.SERIES, "Serie", Icons.Default.Tv),
    NavItem(Tab.SEARCH, "Cerca", Icons.Default.Search),
    NavItem(Tab.LIST, "Lista", Icons.Default.Bookmark),
)

private fun Channel.isAdult(): Boolean = ADULT.containsMatchIn(group) || ADULT.containsMatchIn(name)
private fun Channel.isEvent(): Boolean = groupPriority(group) == 0 || EVENT_NAME.containsMatchIn(name)

private fun groupPriority(name: String): Int {
    val lower = name.lowercase()
    return when {
        lower.contains("event") || lower.contains("champions") || lower.contains("dazn") -> 0
        lower.contains("sport") || lower.contains("eurosport") || lower.contains("calcio") -> 1
        lower.contains("cinema") || lower.contains("film") -> 2
        lower.startsWith("rai") -> 3
        lower.contains("mediaset") || lower.contains("italia") -> 4
        lower.contains("bambin") || lower.contains("cartoon") -> 5
        lower.contains("document") || lower.contains("discovery") || lower.contains("history") -> 6
        lower.contains("music") -> 7
        lower.contains("news") || lower.contains("tg") -> 8
        lower.contains("regional") -> 9
        else -> 10
    }
}

private fun tabLabel(tab: Tab): String = NAV_ITEMS.firstOrNull { it.tab == tab }?.label ?: tab.name

@Composable
fun App(
    initialUrl: String? = null,
    initialFavorites: Set<String> = emptySet(),
    onPlaylistLoaded: (String) -> Unit = {},
    onFavoritesChanged: (Set<String>) -> Unit = {},
) {
    MaterialTheme(colorScheme = CostanzoColors) {
        Surface(Modifier.fillMaxSize(), color = Ink) {
            val client = remember { HttpClient { install(HttpTimeout) { requestTimeoutMillis = 30_000 } } }
            DisposableEffect(Unit) { onDispose { client.close() } }

            var channels by remember { mutableStateOf<List<Channel>>(emptyList()) }
            var epg by remember { mutableStateOf<Map<String, List<Programme>>>(emptyMap()) }
            var favorites by remember { mutableStateOf(initialFavorites) }
            var loading by remember { mutableStateOf(false) }
            var error by remember { mutableStateOf("") }
            var selected by remember { mutableStateOf<Channel?>(null) }
            var tab by remember { mutableStateOf(Tab.HOME) }
            var group by remember { mutableStateOf(ALL_GROUP) }
            var now by remember { mutableStateOf(nowMillis()) }
            val scope = rememberCoroutineScope()

            LaunchedEffect(Unit) {
                while (true) {
                    delay(30_000)
                    now = nowMillis()
                }
            }

            fun toggleFavorite(id: String) {
                val next = if (id in favorites) favorites - id else favorites + id
                favorites = next
                onFavoritesChanged(next)
            }

            fun load(url: String) {
                if (url.isBlank()) return
                scope.launch {
                    loading = true
                    error = ""
                    try {
                        val text = client.get(url.trim()) { header(HttpHeaders.UserAgent, USER_AGENT) }.bodyAsText()
                        val parsed = parseM3u(text, url.trim())
                        channels = parsed.filterNot { it.isAdult() }
                        epg = emptyMap()
                        selected = null
                        tab = Tab.HOME
                        group = ALL_GROUP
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

            val currentFor: (Channel) -> Programme? = { channel -> currentProgramme(programmesFor(channel, epg), now) }

            when {
                selected != null -> PlayerScreen(selected!!, currentFor(selected!!), onClose = { selected = null })
                channels.isEmpty() -> ImportScreen(initialUrl.orEmpty(), loading, error, ::load)
                else -> MainShell(
                    channels = channels,
                    favorites = favorites,
                    tab = tab,
                    group = group,
                    currentFor = currentFor,
                    onTab = { tab = it },
                    onGroup = { group = it },
                    onPlay = { selected = it },
                    onFavorite = ::toggleFavorite,
                    onChangeList = { channels = emptyList(); epg = emptyMap() },
                )
            }
        }
    }
}

@Composable
private fun MainShell(
    channels: List<Channel>,
    favorites: Set<String>,
    tab: Tab,
    group: String,
    currentFor: (Channel) -> Programme?,
    onTab: (Tab) -> Unit,
    onGroup: (String) -> Unit,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onChangeList: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 900.dp
        Row(Modifier.fillMaxSize()) {
            if (wide) Rail(tab, onTab, onChangeList)
            Column(Modifier.weight(1f).fillMaxHeight()) {
                if (!wide) MobileNav(tab, onTab)
                when (tab) {
                    Tab.HOME -> HomeContent(channels, favorites, currentFor, onPlay, onFavorite) {
                        onGroup(ALL_GROUP)
                        onTab(Tab.LIVE)
                    }
                    Tab.LIVE -> LiveContent(channels, favorites, group, currentFor, onPlay, onFavorite, onGroup)
                    Tab.SEARCH -> SearchContent(channels, favorites, currentFor, onPlay, onFavorite)
                    Tab.LIST -> FavoritesContent(channels, favorites, currentFor, onPlay, onFavorite)
                    Tab.MOVIES -> ComingSoon("Film", Icons.Default.Movie)
                    Tab.SERIES -> ComingSoon("Serie TV", Icons.Default.Tv)
                }
            }
        }
    }
}

@Composable
private fun Rail(tab: Tab, onTab: (Tab) -> Unit, onChangeList: () -> Unit) {
    Column(
        Modifier.width(104.dp).fillMaxHeight().background(Brush.verticalGradient(listOf(Panel, Ink))).padding(10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(46.dp).clip(RoundedCornerShape(14.dp))
                .background(Brush.linearGradient(listOf(Blue, Teal))).padding(11.dp),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF04101F)) }
        Text("IPTV", color = TextMain, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.sp, modifier = Modifier.padding(top = 6.dp, bottom = 14.dp))
        NAV_ITEMS.forEach { item ->
            RailItem(item, tab == item.tab) { onTab(item.tab) }
        }
        Spacer(Modifier.weight(1f))
        TextButton(onClick = onChangeList) { Text("Cambia lista", fontSize = 9.sp, color = TextMuted) }
    }
}

@Composable
private fun RailItem(item: NavItem, active: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val background = when {
        focused -> Color.White
        active -> Panel2
        else -> Color.Transparent
    }
    val tint = when {
        focused -> Color(0xFF04101F)
        active -> Teal
        else -> TextMuted
    }
    Box(
        Modifier.fillMaxWidth().padding(vertical = 3.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(background)
            .border(1.dp, if (focused) Color.White else Color.Transparent, RoundedCornerShape(13.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(vertical = 9.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Icon(item.icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
            Text(item.label, color = tint, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
        if (active && !focused) {
            Box(Modifier.align(Alignment.CenterStart).width(3.dp).height(26.dp).clip(RoundedCornerShape(2.dp)).background(Teal))
        }
    }
}

@Composable
private fun MobileNav(tab: Tab, onTab: (Tab) -> Unit) {
    LazyRow(
        Modifier.fillMaxWidth().background(Panel).padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        lazyItems(NAV_ITEMS) { item ->
            val interaction = remember { MutableInteractionSource() }
            val focused by interaction.collectIsFocusedAsState()
            Row(
                Modifier.clip(RoundedCornerShape(999.dp))
                    .background(if (focused) Color.White else if (tab == item.tab) Panel2 else Color.Transparent)
                    .clickable(interactionSource = interaction, indication = null) { onTab(item.tab) }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val tint = if (focused) Color(0xFF04101F) else if (tab == item.tab) Teal else TextMuted
                Icon(item.icon, null, tint = tint, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(item.label, color = tint, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

private fun buildGroups(channels: List<Channel>, favorites: Set<String>, includeFavorites: Boolean): List<Pair<String, List<Channel>>> = buildList {
    if (includeFavorites && favorites.isNotEmpty()) add(FAVORITES_GROUP to channels.filter { it.id in favorites })
    add(ALL_GROUP to channels)
    val events = channels.filter { it.isEvent() }
    if (events.isNotEmpty()) add(EVENT_GROUP to events)
    addAll(
        channels.groupBy { it.group }.entries
            .sortedWith(compareBy({ groupPriority(it.key) }, { it.key.lowercase() }))
            .map { it.key to it.value },
    )
}

private fun groupLabel(name: String): String = when (name) {
    ALL_GROUP -> "Tutte"
    EVENT_GROUP -> "Eventi"
    FAVORITES_GROUP -> FAVORITE_LABEL
    else -> name
}

@Composable
private fun HomeContent(
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onSeeAll: () -> Unit,
) {
    val featured = channels.firstOrNull { it.isEvent() && currentFor(it) != null }
        ?: channels.firstOrNull { groupPriority(it.group) <= 1 && currentFor(it) != null }
        ?: channels.firstOrNull()
    val liveNow = channels.filter { currentFor(it) != null }.take(18)
    val shelves = channels.groupBy { it.group }.entries
        .sortedWith(compareBy({ groupPriority(it.key) }, { it.key.lowercase() }))
        .take(9)
    LazyColumn(Modifier.fillMaxSize()) {
        item { Hero(featured, featured?.let(currentFor), featured != null && featured.id in favorites, onPlay, onFavorite, onSeeAll) }
        if (liveNow.isNotEmpty()) item { Shelf("In onda ora", liveNow, favorites, currentFor, onPlay, onFavorite) }
        lazyItems(shelves) { (name, list) ->
            item { Shelf(name, list.take(20), favorites, currentFor, onPlay, onFavorite) }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun Hero(
    channel: Channel?,
    current: Programme?,
    favorite: Boolean,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onSeeAll: () -> Unit,
) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(80); runCatching { focus.requestFocus() } }
    Box(
        Modifier.fillMaxWidth().height(360.dp).background(
            Brush.linearGradient(listOf(Color(0xFF13213E), Color(0xFF0A0E17), Ink)),
        ),
    ) {
        if (channel?.logo != null) {
            AsyncImage(
                model = channel.logo,
                contentDescription = null,
                modifier = Modifier.fillMaxSize().padding(48.dp),
                contentScale = ContentScale.Fit,
                alpha = 0.16f,
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xD906070B), Ink))))
        Column(Modifier.align(Alignment.BottomStart).padding(horizontal = 34.dp, vertical = 30.dp).widthIn(max = 760.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LiveBadge()
                Spacer(Modifier.width(10.dp))
                Text(channel?.group ?: "COSTANZO IPTV", color = TextMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
            Spacer(Modifier.height(8.dp))
            Text(
                channel?.name ?: "Nessun canale",
                color = TextMain,
                fontSize = 42.sp,
                fontWeight = FontWeight.Black,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(current?.title ?: "Scegli un canale per iniziare", color = Color(0xFFD4DDF0), fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(18.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                if (channel != null) {
                    GradientButton("Guarda ora", Modifier.focusRequester(focus)) { onPlay(channel) }
                    PillButton(if (favorite) "In lista" else "La mia lista", icon = Icons.Default.Star) { onFavorite(channel.id) }
                }
                TextButton(onClick = onSeeAll) { Text("Tutte le dirette", color = TextMuted) }
            }
        }
    }
}

@Composable
private fun Shelf(
    title: String,
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
) {
    if (channels.isEmpty()) return
    Column(Modifier.padding(top = 14.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 26.dp), verticalAlignment = Alignment.Bottom) {
            Text(title, color = TextMain, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(8.dp))
            Text("${channels.size} canali", color = TextMuted, fontSize = 11.sp)
        }
        Spacer(Modifier.height(6.dp))
        LazyRow(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            lazyItems(channels) { channel ->
                ChannelTile(
                    channel = channel,
                    current = currentFor(channel),
                    favorite = channel.id in favorites,
                    onFavorite = { onFavorite(channel.id) },
                    onClick = { onPlay(channel) },
                    modifier = Modifier.width(228.dp),
                )
            }
        }
    }
}

@Composable
private fun LiveContent(
    channels: List<Channel>,
    favorites: Set<String>,
    selectedGroup: String,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onGroup: (String) -> Unit,
) {
    val groups = remember(channels) { buildGroups(channels, favorites, false) }
    val visible = when (selectedGroup) {
        ALL_GROUP -> channels
        EVENT_GROUP -> channels.filter { it.isEvent() }
        else -> channels.filter { it.group == selectedGroup }
    }
    val first = remember { FocusRequester() }
    LaunchedEffect(selectedGroup) { delay(70); runCatching { first.requestFocus() } }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 760.dp
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 26.dp, vertical = 18.dp), verticalAlignment = Alignment.Bottom) {
                Column {
                    Text("DIRETTE", color = Teal, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.6.sp)
                    Text("Canali", color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
                    Text("${visible.size} canali · ${groups.size} categorie", color = TextMuted, fontSize = 12.sp)
                }
                Spacer(Modifier.weight(1f))
                Text(if (selectedGroup == ALL_GROUP) "Tutte" else groupLabel(selectedGroup), color = TextMuted, fontSize = 12.sp)
            }
            Row(Modifier.fillMaxSize()) {
                if (wide) {
                    LazyColumn(Modifier.width(220.dp).fillMaxHeight().padding(horizontal = 12.dp)) {
                        lazyItems(groups) { (name, list) ->
                            CategoryItem(groupLabel(name), list.size, name == selectedGroup) { onGroup(name) }
                        }
                    }
                }
                Column(Modifier.weight(1f).fillMaxSize()) {
                    if (!wide) {
                        LazyRow(
                            Modifier.fillMaxWidth(),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            lazyItems(groups) { (name, list) ->
                                Focusable(Modifier, RoundedCornerShape(999.dp), name == selectedGroup, { onGroup(name) }) {
                                    Text("${groupLabel(name)} (${list.size})", Modifier.padding(horizontal = 14.dp, vertical = 8.dp), fontSize = 12.sp)
                                }
                            }
                        }
                    }
                    LazyVerticalGrid(
                        columns = GridCells.Adaptive(210.dp),
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(18.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        gridItems(visible) { channel ->
                            ChannelTile(
                                channel = channel,
                                current = currentFor(channel),
                                favorite = channel.id in favorites,
                                onFavorite = { onFavorite(channel.id) },
                                onClick = { onPlay(channel) },
                                modifier = if (channel == visible.firstOrNull()) Modifier.focusRequester(first) else Modifier,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CategoryItem(label: String, count: Int, active: Boolean, onClick: () -> Unit) {
    Focusable(Modifier.fillMaxWidth().padding(vertical = 2.dp), RoundedCornerShape(10.dp), active, onClick) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("$count", color = TextMuted, fontSize = 10.sp)
        }
    }
}

@Composable
private fun SearchContent(
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(120); runCatching { focus.requestFocus() } }
    val results = remember(channels, query) {
        val normalized = query.trim().lowercase()
        if (normalized.isBlank()) emptyList() else channels.filter {
            it.name.lowercase().contains(normalized) || it.group.lowercase().contains(normalized)
        }
    }
    Column(Modifier.fillMaxSize().padding(26.dp)) {
        Text("Cerca", color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            singleLine = true,
            placeholder = { Text("Nome canale o gruppo") },
            modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth().focusRequester(focus),
        )
        Spacer(Modifier.height(18.dp))
        if (query.isBlank()) {
            Text("Digita per cercare tra i canali.", color = TextMuted)
        } else if (results.isEmpty()) {
            Text("Nessun risultato per “$query”.", color = TextMuted)
        } else {
            Text("${results.size} risultati", color = TextMuted, fontSize = 12.sp)
            Spacer(Modifier.height(10.dp))
            LazyVerticalGrid(
                columns = GridCells.Adaptive(210.dp),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                gridItems(results) { channel ->
                    ChannelTile(
                        channel = channel,
                        current = currentFor(channel),
                        favorite = channel.id in favorites,
                        onFavorite = { onFavorite(channel.id) },
                        onClick = { onPlay(channel) },
                    )
                }
            }
        }
    }
}

@Composable
private fun FavoritesContent(
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
) {
    val list = channels.filter { it.id in favorites }
    Column(Modifier.fillMaxSize().padding(26.dp)) {
        Text("La mia lista", color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
        Text("${list.size} canali", color = TextMuted, fontSize = 12.sp)
        Spacer(Modifier.height(16.dp))
        if (list.isEmpty()) {
            Text("Nessun preferito. Premi ★ su un canale per aggiungerlo.", color = TextMuted)
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(210.dp),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                gridItems(list) { channel ->
                    ChannelTile(
                        channel = channel,
                        current = currentFor(channel),
                        favorite = true,
                        onFavorite = { onFavorite(channel.id) },
                        onClick = { onPlay(channel) },
                    )
                }
            }
        }
    }
}

@Composable
private fun ComingSoon(title: String, icon: ImageVector) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(
                Modifier.size(76.dp).clip(RoundedCornerShape(22.dp)).background(Panel2),
                contentAlignment = Alignment.Center,
            ) { Icon(icon, null, tint = Blue, modifier = Modifier.size(34.dp)) }
            Text(title, color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
            Text("Il catalogo on demand arriva nella prossima build.", color = TextMuted, fontSize = 13.sp)
        }
    }
}

@Composable
private fun ChannelTile(
    channel: Channel,
    current: Programme?,
    favorite: Boolean,
    onFavorite: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.05f else 1f, label = "focus")
    Box(
        modifier
            .aspectRatio(16f / 9f)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(14.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF182233), Color(0xFF090C13))))
            .border(if (focused) 2.dp else 1.dp, if (focused) Color.White else Line, RoundedCornerShape(14.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
    ) {
        if (channel.logo != null) {
            AsyncImage(
                model = channel.logo,
                contentDescription = null,
                modifier = Modifier.fillMaxSize().padding(22.dp),
                contentScale = ContentScale.Fit,
            )
        } else {
            Text(
                channel.name.take(2).uppercase(),
                color = Color(0xFF3A4A6A),
                fontSize = 34.sp,
                fontWeight = FontWeight.Black,
                modifier = Modifier.align(Alignment.Center),
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0x22000000), Color(0xDD090C13)))))
        Row(Modifier.align(Alignment.TopStart).padding(8.dp)) { LiveBadge() }
        IconButton(onClick = onFavorite, modifier = Modifier.align(Alignment.TopEnd).size(32.dp)) {
            Icon(Icons.Default.Star, null, tint = if (favorite) Gold else Color(0x99FFFFFF), modifier = Modifier.size(17.dp))
        }
        Column(Modifier.align(Alignment.BottomStart).padding(10.dp)) {
            Text(channel.name, color = TextMain, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(current?.title ?: channel.group, color = Color(0xFFB5C3DE), fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (focused) {
            Box(
                Modifier.align(Alignment.Center).size(42.dp).clip(CircleShape).background(Color(0xCCFFFFFF)),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF04101F)) }
        }
    }
}

@Composable
private fun LiveBadge() {
    Row(
        Modifier.clip(RoundedCornerShape(4.dp)).background(LiveRed).padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(4.dp).clip(CircleShape).background(Color.White))
        Spacer(Modifier.width(4.dp))
        Text("LIVE", color = Color.White, fontSize = 8.sp, fontWeight = FontWeight.Black)
    }
}

@Composable
private fun GradientButton(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    Row(
        modifier.clip(RoundedCornerShape(999.dp))
            .background(Brush.linearGradient(listOf(Blue, Teal)))
            .border(if (focused) 2.dp else 0.dp, Color.White, RoundedCornerShape(999.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF04101F))
        Spacer(Modifier.width(6.dp))
        Text(label, color = Color(0xFF04101F), fontSize = 13.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun PillButton(label: String, icon: ImageVector, onClick: () -> Unit) {
    Focusable(Modifier, RoundedCornerShape(999.dp), false, onClick) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = Color.Unspecified, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text(label, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun Focusable(
    modifier: Modifier,
    shape: RoundedCornerShape,
    active: Boolean,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    Box(
        modifier
            .clip(shape)
            .background(if (focused) Color.White else if (active) Panel2 else Color.Transparent)
            .border(1.dp, if (focused) Color.White else Line, shape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        androidx.compose.runtime.CompositionLocalProvider(
            androidx.compose.material3.LocalContentColor provides if (focused) Color(0xFF04101F) else TextMain,
        ) { content() }
    }
}

@Composable
private fun ImportScreen(initialUrl: String, loading: Boolean, error: String, onLoad: (String) -> Unit) {
    var url by remember { mutableStateOf(initialUrl) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(100); runCatching { focus.requestFocus() } }
    Box(
        Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF101B31), Ink))),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 720.dp).padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("COSTANZO", color = Blue, fontSize = 52.sp, fontWeight = FontWeight.Black, letterSpacing = 2.sp)
            Text("IPTV", color = Teal, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = 9.sp)
            Spacer(Modifier.height(8.dp))
            Text("La tua TV, le dirette e la guida EPG. In un'unica app.", color = TextMuted, fontSize = 14.sp)
            OutlinedTextField(
                value = url,
                onValueChange = { url = it },
                label = { Text("Link lista M3U") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(onClick = { onLoad(url) }, enabled = !loading && url.isNotBlank(), modifier = Modifier.focusRequester(focus)) {
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text("Carica lista")
            }
            if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A8A), fontSize = 13.sp)
        }
    }
}

@Composable
private fun PlayerScreen(channel: Channel, current: Programme?, onClose: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        NativeVideoPlayer(channel, Modifier.fillMaxSize())
        Column(
            Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color(0xDD000000), Color.Transparent))).padding(18.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(channel.name, color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = onClose) { Text("Chiudi") }
            }
            current?.let { Text(it.title, color = TextMuted, fontSize = 13.sp) }
        }
    }
}
