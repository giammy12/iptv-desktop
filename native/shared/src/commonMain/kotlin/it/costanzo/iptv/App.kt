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
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json
import it.costanzo.iptv.epg.buildEpgIndex
import it.costanzo.iptv.epg.currentProgramme
import it.costanzo.iptv.epg.gunzipIfNeeded
import it.costanzo.iptv.epg.parseXmltv
import it.costanzo.iptv.epg.programmesFor
import it.costanzo.iptv.epg.readEpgCache
import it.costanzo.iptv.epg.writeEpgCache
import it.costanzo.iptv.m3u.parseM3u
import it.costanzo.iptv.m3u.parseM3uEpgUrls
import it.costanzo.iptv.model.Channel
import it.costanzo.iptv.model.MediaCard
import it.costanzo.iptv.model.MediaType
import it.costanzo.iptv.model.Programme
import it.costanzo.iptv.player.NativeVideoPlayer
import it.costanzo.iptv.player.VodStream
import it.costanzo.iptv.player.resolveVodStream
import it.costanzo.iptv.tmdb.Genre
import it.costanzo.iptv.tmdb.TmdbClient
import it.costanzo.iptv.util.PlatformBackHandler
import it.costanzo.iptv.util.nowMillis
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime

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

private data class VodPlayback(val title: String, val stream: VodStream, val poster: String?)

private fun mixMedia(movies: List<MediaCard>, series: List<MediaCard>, limit: Int): List<MediaCard> {
    val mixed = mutableListOf<MediaCard>()
    var index = 0
    while (mixed.size < limit && (index < movies.size || index < series.size)) {
        movies.getOrNull(index)?.let { mixed.add(it) }
        series.getOrNull(index)?.let { mixed.add(it) }
        index++
    }
    return mixed
}

private fun timeLabel(epoch: Long): String {
    val local = Instant.fromEpochMilliseconds(epoch).toLocalDateTime(TimeZone.currentSystemDefault())
    return "${local.hour.toString().padStart(2, '0')}:${local.minute.toString().padStart(2, '0')}"
}

private fun ratingLabel(value: Double): String = ((value * 10).toInt() / 10.0).toString().replace('.', ',')

@Composable
fun App(
    initialUrl: String? = null,
    initialFavorites: Set<String> = emptySet(),
    onPlaylistLoaded: (String) -> Unit = {},
    onFavoritesChanged: (Set<String>) -> Unit = {},
) {
    MaterialTheme(colorScheme = CostanzoColors) {
        Surface(Modifier.fillMaxSize(), color = Ink) {
            val client = remember {
                HttpClient {
                    install(HttpTimeout) { requestTimeoutMillis = 15_000; connectTimeoutMillis = 8_000 }
                    install(ContentNegotiation) { json(Json { ignoreUnknownKeys = true }) }
                }
            }
            DisposableEffect(Unit) { onDispose { client.close() } }

            var channels by remember { mutableStateOf<List<Channel>>(emptyList()) }
            var epg by remember { mutableStateOf<Map<String, List<Programme>>>(emptyMap()) }
            var favorites by remember { mutableStateOf(initialFavorites) }
            var loading by remember { mutableStateOf(!initialUrl.isNullOrBlank()) }
            var error by remember { mutableStateOf("") }
            var selected by remember { mutableStateOf<Channel?>(null) }
            var tab by remember { mutableStateOf(Tab.HOME) }
            var group by remember { mutableStateOf(ALL_GROUP) }
            var now by remember { mutableStateOf(nowMillis()) }
            var mediaDetail by remember { mutableStateOf<MediaCard?>(null) }
            var playback by remember { mutableStateOf<VodPlayback?>(null) }
            var resolving by remember { mutableStateOf(false) }
            var playbackError by remember { mutableStateOf("") }
            var movies by remember { mutableStateOf<List<MediaCard>>(emptyList()) }
            var series by remember { mutableStateOf<List<MediaCard>>(emptyList()) }
            var movieGenres by remember { mutableStateOf<List<Genre>>(emptyList()) }
            var seriesGenres by remember { mutableStateOf<List<Genre>>(emptyList()) }
            var vodLoading by remember { mutableStateOf(true) }
            val scope = rememberCoroutineScope()
            val tmdb = remember { TmdbClient(client) }

            LaunchedEffect(Unit) {
                while (true) {
                    delay(30_000)
                    now = nowMillis()
                }
            }

            LaunchedEffect(Unit) {
                vodLoading = true
                coroutineScope {
                    launch { runCatching { tmdb.popular(MediaType.MOVIE) }.onSuccess { movies = it } }
                    launch { runCatching { tmdb.popular(MediaType.TV) }.onSuccess { series = it } }
                    launch { runCatching { tmdb.genres(MediaType.MOVIE) }.onSuccess { movieGenres = it } }
                    launch { runCatching { tmdb.genres(MediaType.TV) }.onSuccess { seriesGenres = it } }
                }
                vodLoading = false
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

                        val epgUrls = parseM3uEpgUrls(text)
                        if (epgUrls.isNotEmpty()) {
                            scope.launch {
                                val cached = runCatching { readEpgCache() }.getOrNull()
                                if (cached != null) {
                                    val parsed = withContext(Dispatchers.Default) { parseXmltv(cached) }
                                    if (epg.isEmpty()) epg = parsed
                                }
                                var cachePayload: String? = null
                                val merged = mutableMapOf<String, List<Programme>>()
                                for (source in epgUrls) {
                                    runCatching {
                                        val bytes = client.get(source) { header(HttpHeaders.UserAgent, USER_AGENT) }.body<ByteArray>()
                                        val xml = gunzipIfNeeded(bytes).decodeToString()
                                        if (cachePayload == null) cachePayload = xml
                                        withContext(Dispatchers.Default) { parseXmltv(xml) }
                                    }.onSuccess { part ->
                                        part.forEach { (id, list) ->
                                            merged[id] = (merged[id].orEmpty() + list)
                                                .distinctBy { it.start to it.title }
                                                .sortedBy(Programme::start)
                                        }
                                        println("EPG ok $source: ${part.size} canali")
                                    }.onFailure { println("EPG errore $source: ${it.message}") }
                                }
                                if (merged.isNotEmpty()) epg = merged
                                if (cachePayload != null && cached == null) {
                                    runCatching { writeEpgCache(cachePayload!!) }
                                }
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
                if (!initialUrl.isNullOrBlank() && channels.isEmpty()) load(initialUrl)
            }

            val epgIndex = remember(epg) { buildEpgIndex(epg) }
            val currentFor: (Channel) -> Programme? = { channel -> currentProgramme(programmesFor(channel, epgIndex), now) }

            val openMedia: (MediaCard) -> Unit = {
                mediaDetail = it
                playbackError = ""
            }

            PlatformBackHandler(enabled = playback != null || selected != null || mediaDetail != null) {
                when {
                    playback != null -> playback = null
                    selected != null -> selected = null
                    else -> {
                        mediaDetail = null
                        playbackError = ""
                    }
                }
            }

            when {
                playback != null -> VodPlayerScreen(playback!!) { playback = null }
                selected != null -> PlayerScreen(selected!!, currentFor(selected!!), onClose = { selected = null })
                mediaDetail != null -> MediaDetailScreen(
                    media = mediaDetail!!,
                    resolving = resolving,
                    error = playbackError,
                    onClose = { mediaDetail = null; playbackError = "" },
                    onPlay = { media ->
                        scope.launch {
                            resolving = true
                            playbackError = ""
                            val stream = runCatching { resolveVodStream(media.mediaType, media.id) }.getOrNull()
                            resolving = false
                            if (stream != null && mediaDetail?.id == media.id) {
                                playback = VodPlayback(media.title, stream, media.poster)
                            } else if (stream == null && mediaDetail?.id == media.id) {
                                playbackError = "Stream non disponibile per questo titolo. Riprova tra poco."
                            }
                        }
                    },
                )
                channels.isEmpty() && loading -> LoadingScreen()
                channels.isEmpty() -> ImportScreen(initialUrl.orEmpty(), loading, error, ::load)
                else -> MainShell(
                    channels = channels,
                    favorites = favorites,
                    tab = tab,
                    group = group,
                    currentFor = currentFor,
                    movies = movies,
                    series = series,
                    movieGenres = movieGenres,
                    seriesGenres = seriesGenres,
                    vodLoading = vodLoading,
                    tmdb = tmdb,
                    onOpenMedia = openMedia,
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
    movies: List<MediaCard>,
    series: List<MediaCard>,
    movieGenres: List<Genre>,
    seriesGenres: List<Genre>,
    vodLoading: Boolean,
    tmdb: TmdbClient,
    onOpenMedia: (MediaCard) -> Unit,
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
                    Tab.HOME -> HomeContent(
                        channels = channels,
                        favorites = favorites,
                        currentFor = currentFor,
                        movies = movies,
                        series = series,
                        onPlay = onPlay,
                        onFavorite = onFavorite,
                        onOpenMedia = onOpenMedia,
                        onChangeList = onChangeList,
                    ) {
                        onGroup(ALL_GROUP)
                        onTab(Tab.LIVE)
                    }
                    Tab.LIVE -> LiveContent(channels, favorites, group, currentFor, onPlay, onFavorite, onGroup)
                    Tab.MOVIES -> CatalogContent(
                        title = "Film",
                        eyebrow = "CINEMA A CASA",
                        type = MediaType.MOVIE,
                        tmdb = tmdb,
                        initial = movies,
                        genres = movieGenres,
                        loading = vodLoading,
                        onOpen = onOpenMedia,
                    )
                    Tab.SERIES -> CatalogContent(
                        title = "Serie TV",
                        eyebrow = "MARATONE",
                        type = MediaType.TV,
                        tmdb = tmdb,
                        initial = series,
                        genres = seriesGenres,
                        loading = vodLoading,
                        onOpen = onOpenMedia,
                    )
                    Tab.SEARCH -> SearchContent(channels, favorites, currentFor, onPlay, onFavorite)
                    Tab.LIST -> FavoritesContent(channels, favorites, currentFor, onPlay, onFavorite)
                }
            }
        }
    }
}

@Composable
private fun Rail(tab: Tab, onTab: (Tab) -> Unit, onChangeList: () -> Unit) {
    Column(
        Modifier.width(100.dp).fillMaxHeight().background(Brush.verticalGradient(listOf(Panel, Ink))).padding(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(42.dp).clip(RoundedCornerShape(13.dp))
                .background(Brush.linearGradient(listOf(Blue, Teal))).padding(10.dp),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF04101F)) }
        Text("IPTV", color = TextMain, fontSize = 9.sp, fontWeight = FontWeight.Black, letterSpacing = 1.8.sp, modifier = Modifier.padding(top = 5.dp, bottom = 10.dp))
        NAV_ITEMS.forEach { item ->
            RailItem(item, tab == item.tab) { onTab(item.tab) }
        }
    }
}

@Composable
private fun RailItem(item: NavItem, active: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.03f else 1f, label = "railFocus")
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
        Modifier.fillMaxWidth().padding(vertical = 2.dp)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(12.dp))
            .background(background)
            .border(1.dp, if (focused) Color.White else Color.Transparent, RoundedCornerShape(12.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Icon(item.icon, contentDescription = null, tint = tint, modifier = Modifier.size(20.dp))
            Text(item.label, color = tint, fontSize = 9.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
        if (active && !focused) {
            Box(
                Modifier.align(Alignment.CenterStart).padding(start = 4.dp)
                    .width(3.dp).height(22.dp).clip(RoundedCornerShape(2.dp)).background(Teal),
            )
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
    movies: List<MediaCard>,
    series: List<MediaCard>,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onOpenMedia: (MediaCard) -> Unit,
    onChangeList: () -> Unit,
    onSeeAll: () -> Unit,
) {
    val featured = channels.firstOrNull { it.isEvent() && currentFor(it) != null }
        ?: channels.firstOrNull { groupPriority(it.group) <= 1 && currentFor(it) != null }
        ?: channels.firstOrNull()
    val liveNow = channels.filter { currentFor(it) != null }.take(8)
    val mixed = mixMedia(movies, series, 16)
    val heroFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        repeat(4) { attempt ->
            delay(300L + attempt * 250L)
            runCatching { heroFocus.requestFocus() }
        }
    }
    LazyColumn(Modifier.fillMaxSize()) {
        item { Hero(featured, featured?.let(currentFor), featured != null && featured.id in favorites, onPlay, onFavorite, onChangeList, onSeeAll, heroFocus) }
        if (liveNow.isNotEmpty()) item { Shelf("In onda ora", liveNow, favorites, currentFor, onPlay, onFavorite) }
        if (mixed.isNotEmpty()) item { MediaShelf("Film e Serie", mixed, onOpenMedia) }
        if (movies.isNotEmpty()) item { MediaShelf("Film del momento", movies.take(16), onOpenMedia) }
        if (series.isNotEmpty()) item { MediaShelf("Serie del momento", series.take(16), onOpenMedia) }
        item { Shelf("Tutte le dirette", channels.take(18), favorites, currentFor, onPlay, onFavorite) }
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
    onChangeList: () -> Unit,
    onSeeAll: () -> Unit,
    focus: FocusRequester,
) {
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
            Text(
                current?.title ?: channel?.let { "Diretta · ${it.group}" } ?: "Scegli un canale per iniziare",
                color = Color(0xFFD4DDF0),
                fontSize = 15.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(18.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                if (channel != null) {
                    GradientButton("Guarda ora", Modifier.focusRequester(focus)) { onPlay(channel) }
                    PillButton(if (favorite) "In lista" else "La mia lista", icon = Icons.Default.Star) { onFavorite(channel.id) }
                }
                TextButton(onClick = onSeeAll) { Text("Tutte le dirette", color = TextMuted) }
                TextButton(onClick = onChangeList) { Text("Cambia lista", color = TextMuted) }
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
private fun MediaShelf(title: String, items: List<MediaCard>, onOpen: (MediaCard) -> Unit) {
    if (items.isEmpty()) return
    Column(Modifier.padding(top = 14.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 26.dp), verticalAlignment = Alignment.Bottom) {
            Text(title, color = TextMain, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(8.dp))
            Text("${items.size} titoli", color = TextMuted, fontSize = 11.sp)
        }
        Spacer(Modifier.height(6.dp))
        LazyRow(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            lazyItems(items) { media ->
                MediaPosterTile(media, Modifier.width(148.dp)) { onOpen(media) }
            }
        }
    }
}

@Composable
private fun MediaPosterTile(media: MediaCard, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.06f else 1f, label = "posterFocus")
    Box(
        modifier
            .aspectRatio(2f / 3f)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(12.dp))
            .background(Panel2)
            .border(if (focused) 2.dp else 1.dp, if (focused) Color.White else Line, RoundedCornerShape(12.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
    ) {
        if (media.poster != null) {
            AsyncImage(
                model = media.poster,
                contentDescription = media.title,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
            )
        } else {
            Text(
                media.title.take(2).uppercase(),
                color = Color(0xFF3A4A6A),
                fontSize = 28.sp,
                fontWeight = FontWeight.Black,
                modifier = Modifier.align(Alignment.Center),
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0x33000000), Color(0xF2070A12)))))
        Box(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().height(84.dp)
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xF5070A12)))),
        )
        media.rating?.let { rating ->
            Row(
                Modifier.align(Alignment.TopStart).padding(7.dp)
                    .clip(RoundedCornerShape(6.dp)).background(Color(0xCC070A12)).padding(horizontal = 5.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Default.Star, null, tint = Gold, modifier = Modifier.size(10.dp))
                Spacer(Modifier.width(3.dp))
                Text(ratingLabel(rating), color = TextMain, fontSize = 9.sp, fontWeight = FontWeight.Bold)
            }
        }
        Text(
            if (media.mediaType == MediaType.MOVIE) "FILM" else "SERIE",
            color = Color(0xFF04101F),
            fontSize = 7.5.sp,
            fontWeight = FontWeight.Black,
            modifier = Modifier.align(Alignment.TopEnd).padding(7.dp)
                .clip(RoundedCornerShape(5.dp)).background(Teal).padding(horizontal = 5.dp, vertical = 2.dp),
        )
        Column(Modifier.align(Alignment.BottomStart).padding(9.dp)) {
            Text(media.title, color = TextMain, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            media.year?.let { Text(it, color = Color(0xFF9FAECB), fontSize = 9.5.sp) }
        }
        if (focused) {
            Box(
                Modifier.align(Alignment.Center).size(40.dp).clip(CircleShape).background(Color(0xE6FFFFFF)),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF04101F)) }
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
    LaunchedEffect(selectedGroup) {
        repeat(3) { attempt ->
            delay(120L + attempt * 250L)
            runCatching { first.requestFocus() }
        }
    }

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
private fun CatalogContent(
    title: String,
    eyebrow: String,
    type: MediaType,
    tmdb: TmdbClient,
    initial: List<MediaCard>,
    genres: List<Genre>,
    loading: Boolean,
    onOpen: (MediaCard) -> Unit,
) {
    var selectedGenre by remember(type) { mutableStateOf<Int?>(null) }
    var items by remember(type) { mutableStateOf(initial) }
    var busy by remember(type) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(initial) { if (initial.isNotEmpty()) items = initial }

    fun selectGenre(id: Int?) {
        selectedGenre = id
        busy = true
        scope.launch {
            val result = runCatching {
                if (id == null) tmdb.popular(type) else tmdb.discover(type, id)
            }.getOrNull()
            if (!result.isNullOrEmpty()) items = result
            busy = false
        }
    }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 26.dp, end = 26.dp, top = 20.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            Column {
                Text(eyebrow, color = Teal, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.6.sp)
                Text(title, color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
                Text("${items.size} titoli · filtra per genere", color = TextMuted, fontSize = 12.sp)
            }
            Spacer(Modifier.weight(1f))
            if (busy) Text("Aggiorno…", color = Teal, fontSize = 12.sp)
        }
        Spacer(Modifier.height(10.dp))
        LazyRow(
            Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 22.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                Focusable(Modifier, RoundedCornerShape(999.dp), selectedGenre == null, { selectGenre(null) }) {
                    Text("Tutti", Modifier.padding(horizontal = 14.dp, vertical = 8.dp), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            lazyItems(genres) { genre ->
                Focusable(Modifier, RoundedCornerShape(999.dp), selectedGenre == genre.id, { selectGenre(genre.id) }) {
                    Text(genre.name, Modifier.padding(horizontal = 14.dp, vertical = 8.dp), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        when {
            (loading || busy) && items.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Teal)
            }
            items.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Nessun titolo disponibile.", color = TextMuted)
            }
            else -> LazyVerticalGrid(
                columns = GridCells.Adaptive(150.dp),
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(22.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                gridItems(items) { media -> MediaPosterTile(media) { onOpen(media) } }
            }
        }
    }
}

@Composable
private fun MediaDetailScreen(
    media: MediaCard,
    resolving: Boolean,
    error: String,
    onClose: () -> Unit,
    onPlay: (MediaCard) -> Unit,
) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(media.id) { delay(300); runCatching { focus.requestFocus() } }
    Box(Modifier.fillMaxSize().background(Ink)) {
        if (media.backdrop != null) {
            AsyncImage(
                model = media.backdrop,
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
                alpha = 0.4f,
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xF005070C), Color(0xCC05070C), Color(0xF005070C)))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0x9905070C), Ink))))
        Column(Modifier.fillMaxSize().padding(horizontal = 44.dp, vertical = 32.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onClose) { Text("‹ Indietro", color = TextMain) }
                Spacer(Modifier.weight(1f))
                Text(
                    if (media.mediaType == MediaType.MOVIE) "FILM" else "SERIE TV",
                    color = Teal,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Black,
                    letterSpacing = 2.4.sp,
                )
            }
            Spacer(Modifier.weight(1f))
            Row(verticalAlignment = Alignment.Bottom) {
                if (media.poster != null) {
                    AsyncImage(
                        model = media.poster,
                        contentDescription = media.title,
                        modifier = Modifier.width(190.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(16.dp)),
                        contentScale = ContentScale.Crop,
                    )
                    Spacer(Modifier.width(26.dp))
                }
                Column(Modifier.widthIn(max = 760.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        media.year?.let {
                            Text(it, color = TextMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                        media.rating?.let {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Star, null, tint = Gold, modifier = Modifier.size(13.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(ratingLabel(it), color = Gold, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(media.title, color = TextMain, fontSize = 44.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(12.dp))
                    Text(
                        media.overview ?: "Sinossi non disponibile per questo titolo.",
                        color = Color(0xFFCBD6EA),
                        fontSize = 14.sp,
                        maxLines = 6,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(20.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        GradientButton(if (resolving) "Preparo lo stream…" else "Guarda ora", Modifier.focusRequester(focus), loading = resolving) {
                            if (!resolving) onPlay(media)
                        }
                        TextButton(onClick = onClose) { Text("Chiudi", color = TextMuted) }
                    }
                    if (error.isNotBlank()) {
                        Spacer(Modifier.height(10.dp))
                        Text(error, color = Color(0xFFFF8A8A), fontSize = 13.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun VodPlayerScreen(playback: VodPlayback, onClose: () -> Unit) {
    val channel = remember(playback) {
        Channel(
            id = "vod",
            name = playback.title,
            url = playback.stream.url,
            group = "VOD",
            logo = playback.poster,
            userAgent = USER_AGENT,
            referrer = playback.stream.referrer,
            forceHls = true,
        )
    }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        NativeVideoPlayer(channel, Modifier.fillMaxSize())
        Box(
            Modifier.fillMaxWidth().height(170.dp)
                .background(Brush.verticalGradient(listOf(Color(0xE605070C), Color(0x6605070C), Color.Transparent))),
        ) {
            Row(Modifier.padding(horizontal = 24.dp, vertical = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(playback.title, color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = onClose) { Text("Chiudi") }
            }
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
            .background(Brush.linearGradient(listOf(Color(0xFF162033), Color(0xFF070A12))))
            .border(if (focused) 2.dp else 1.dp, if (focused) Color.White else Line, RoundedCornerShape(14.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
    ) {
        if (channel.logo != null) {
            AsyncImage(
                model = channel.logo,
                contentDescription = null,
                modifier = Modifier.fillMaxSize().padding(start = 26.dp, end = 26.dp, top = 14.dp, bottom = 48.dp),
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
        Box(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().height(72.dp)
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xE605070C), Color(0xFF05070C)))),
        )
        Row(Modifier.align(Alignment.TopStart).padding(8.dp)) { LiveBadge() }
        IconButton(onClick = onFavorite, modifier = Modifier.align(Alignment.TopEnd).size(32.dp)) {
            Icon(Icons.Default.Star, null, tint = if (favorite) Gold else Color(0x99FFFFFF), modifier = Modifier.size(17.dp))
        }
        Column(Modifier.align(Alignment.BottomStart).padding(start = 10.dp, end = 10.dp, bottom = 9.dp)) {
            Text(channel.name, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                current?.title ?: channel.group,
                color = Color(0xFFD3DDF0),
                fontSize = 10.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (current != null) {
                Text("${timeLabel(current.start)} · ${timeLabel(current.stop)}", color = Color(0xFF93A4C4), fontSize = 9.sp)
            }
        }
        current?.let {
            val progress = if (it.stop > it.start) ((nowMillis() - it.start).toFloat() / (it.stop - it.start)).coerceIn(0f, 1f) else 0f
            Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(3.dp).background(Color(0x33FFFFFF))) {
                Box(Modifier.fillMaxWidth(progress).height(3.dp).background(Brush.horizontalGradient(listOf(Blue, Teal))))
            }
        }
        if (focused) {
            Box(
                Modifier.align(Alignment.Center).size(42.dp).clip(CircleShape).background(Color(0xE6FFFFFF)),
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
private fun GradientButton(label: String, modifier: Modifier = Modifier, loading: Boolean = false, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.04f else 1f, label = "buttonFocus")
    Row(
        modifier.graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(999.dp))
            .background(Brush.linearGradient(listOf(Blue, Teal)))
            .border(if (focused) 3.dp else 0.dp, Color.White, RoundedCornerShape(999.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (loading) {
            CircularProgressIndicator(Modifier.size(16.dp), color = Color(0xFF04101F), strokeWidth = 2.dp)
        } else {
            Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF04101F))
        }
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
private fun LoadingScreen() {
    Box(
        Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF101B31), Ink))),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("COSTANZO", color = Blue, fontSize = 52.sp, fontWeight = FontWeight.Black, letterSpacing = 2.sp)
            Text("IPTV", color = Teal, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = 9.sp)
            Spacer(Modifier.height(10.dp))
            CircularProgressIndicator(color = Teal, strokeWidth = 3.dp)
            Text("Carico la tua lista…", color = TextMuted, fontSize = 14.sp)
        }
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
        Box(
            Modifier.fillMaxWidth().height(170.dp)
                .background(Brush.verticalGradient(listOf(Color(0xE605070C), Color(0x6605070C), Color.Transparent))),
        ) {
            Column(Modifier.padding(horizontal = 24.dp, vertical = 18.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(channel.name, color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = onClose) { Text("Chiudi") }
                }
                current?.let { Text(it.title, color = Color(0xFFD6E0F2), fontSize = 13.sp) }
                current?.description?.let {
                    Text(
                        it,
                        color = Color(0xFF9FB0CE),
                        fontSize = 12.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.widthIn(max = 760.dp),
                    )
                }
            }
        }
    }
}
