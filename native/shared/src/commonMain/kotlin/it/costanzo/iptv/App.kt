package it.costanzo.iptv

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items as lazyItems
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlayCircle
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
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.Dp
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
import it.costanzo.iptv.epg.supportsEpg
import it.costanzo.iptv.epg.writeEpgCache
import it.costanzo.iptv.m3u.parseM3u
import it.costanzo.iptv.m3u.parseM3uEpgUrls
import it.costanzo.iptv.m3u.readPlaylistCache
import it.costanzo.iptv.m3u.writePlaylistCache
import it.costanzo.iptv.model.Channel
import it.costanzo.iptv.model.MediaCard
import it.costanzo.iptv.model.MediaType
import it.costanzo.iptv.model.Programme
import it.costanzo.iptv.player.HandleExternalPlayerClose
import it.costanzo.iptv.player.LandscapePlayer
import it.costanzo.iptv.player.NativeVideoPlayer
import it.costanzo.iptv.player.VodStream
import it.costanzo.iptv.player.resolveVodStream
import it.costanzo.iptv.tmdb.Genre
import it.costanzo.iptv.tmdb.TmdbCast
import it.costanzo.iptv.tmdb.TmdbClient
import it.costanzo.iptv.tmdb.TmdbDetail
import it.costanzo.iptv.tmdb.TmdbEpisode
import it.costanzo.iptv.tmdb.TmdbSeason
import it.costanzo.iptv.ui.allowRemoteImage
import it.costanzo.iptv.ui.QrCode
import it.costanzo.iptv.util.PlatformBackHandler
import it.costanzo.iptv.util.nowMillis
import it.costanzo.iptv.util.startListPairingServer
import it.costanzo.iptv.util.stopListPairingServer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString

private val Ink = Color(0xFF050507)
private val Panel = Color(0xFF0D0D10)
private val Panel2 = Color(0xFF17171B)
private val Line = Color(0xFF26262C)
private val TextMain = Color(0xFFF5F5F7)
private val TextMuted = Color(0xFFA0A0AA)
private val Blue = Color(0xFFE50914)
private val Teal = Color(0xFFFF4D57)
private val Gold = Color(0xFFFFC24B)
private val LiveRed = Color(0xFFFF2030)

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

private enum class Tab { HOME, CONTINUE, LIVE, MOVIES, SERIES, SEARCH, LIST, ACCOUNT }

private data class NavItem(val tab: Tab, val label: String, val icon: ImageVector)

private val NAV_ITEMS = listOf(
    NavItem(Tab.HOME, "Home", Icons.Default.Home),
    NavItem(Tab.CONTINUE, "Continua", Icons.Default.PlayCircle),
    NavItem(Tab.LIVE, "Dirette", Icons.Default.LiveTv),
    NavItem(Tab.MOVIES, "Film", Icons.Default.Movie),
    NavItem(Tab.SERIES, "Serie", Icons.Default.Tv),
    NavItem(Tab.LIST, "La mia lista", Icons.Default.Bookmark),
)

private val ACCOUNT_ITEM = NavItem(Tab.ACCOUNT, "Account", Icons.Default.Person)

private val MOBILE_NAV_ITEMS = NAV_ITEMS + listOf(
    NavItem(Tab.SEARCH, "Cerca", Icons.Default.Search),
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

private data class VodPlayback(
    val media: MediaCard,
    val stream: VodStream,
    val season: Int = 1,
    val episode: Int = 1,
    val startAt: Long = 0,
)

@Serializable
private data class StoredWatch(
    val id: Int,
    val type: String,
    val title: String,
    val poster: String? = null,
    val backdrop: String? = null,
    val year: String? = null,
    val rating: Double? = null,
    val overview: String? = null,
    val season: Int = 1,
    val episode: Int = 1,
    val position: Long = 0,
    val duration: Long = 0,
    val updatedAt: Long = 0,
)

private data class WatchItem(
    val media: MediaCard,
    val season: Int,
    val episode: Int,
    val position: Long,
    val duration: Long,
    val updatedAt: Long,
) {
    val key: String get() = watchKey(media.id, season, episode)
    val fraction: Float get() = if (duration > 0) (position.toFloat() / duration).coerceIn(0f, 1f) else 0f
}

private fun watchKey(id: Int, season: Int, episode: Int): String = "$id:$season:$episode"

private fun WatchItem.toStored(): StoredWatch = StoredWatch(
    id = media.id,
    type = media.mediaType.name,
    title = media.title,
    poster = media.poster,
    backdrop = media.backdrop,
    year = media.year,
    rating = media.rating,
    overview = media.overview,
    season = season,
    episode = episode,
    position = position,
    duration = duration,
    updatedAt = updatedAt,
)

private fun StoredWatch.toItem(): WatchItem = WatchItem(
    media = MediaCard(
        id = id,
        mediaType = if (type == "TV") MediaType.TV else MediaType.MOVIE,
        title = title,
        year = year,
        rating = rating,
        poster = poster,
        backdrop = backdrop,
        overview = overview,
    ),
    season = season,
    episode = episode,
    position = position,
    duration = duration,
    updatedAt = updatedAt,
)

private fun parseWatch(raw: String?): Map<String, WatchItem> {
    if (raw.isNullOrBlank()) return emptyMap()
    return runCatching {
        Json { ignoreUnknownKeys = true }.decodeFromString<List<StoredWatch>>(raw)
            .map { it.toItem() }
            .associateBy { it.key }
    }.getOrDefault(emptyMap())
}

private fun encodeWatch(items: Map<String, WatchItem>): String =
    Json.encodeToString(items.values.map { it.toStored() })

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

private fun runtimeLabel(minutes: Int): String =
    if (minutes >= 60) "${minutes / 60}h ${minutes % 60}m" else "${minutes}m"

@Composable
fun App(
    initialUrl: String? = null,
    initialFavorites: Set<String> = emptySet(),
    initialProgress: String? = null,
    onPlaylistLoaded: (String) -> Unit = {},
    onFavoritesChanged: (Set<String>) -> Unit = {},
    onProgressChanged: (String) -> Unit = {},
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
            var watch by remember { mutableStateOf(parseWatch(initialProgress)) }
            var playlistUrl by remember { mutableStateOf(initialUrl.orEmpty()) }
            var accountMessage by remember { mutableStateOf("") }
            var loading by remember { mutableStateOf(!initialUrl.isNullOrBlank()) }
            var error by remember { mutableStateOf("") }
            var selected by remember { mutableStateOf<Channel?>(null) }
            var tab by remember { mutableStateOf(Tab.HOME) }
            var query by remember { mutableStateOf("") }
            var group by remember { mutableStateOf(ALL_GROUP) }
            var now by remember { mutableStateOf(nowMillis()) }
            var pairing by remember { mutableStateOf(false) }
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

            fun load(url: String, silent: Boolean = false) {
                if (url.isBlank()) return
                scope.launch {
                    loading = true
                    error = ""
                    try {
                        val text = client.get(url.trim()) { header(HttpHeaders.UserAgent, USER_AGENT) }.bodyAsText()
                        val parsed = parseM3u(text, url.trim())
                        channels = parsed.filterNot { it.isAdult() }
                        playlistUrl = url.trim()
                        if (!silent) {
                            selected = null
                            tab = Tab.HOME
                            group = ALL_GROUP
                        }
                        onPlaylistLoaded(url.trim())
                        runCatching { writePlaylistCache(text) }
                        accountMessage = "Lista aggiornata: ${channels.size} canali."

                        val epgUrls = parseM3uEpgUrls(text)
                        if (supportsEpg() && epgUrls.isNotEmpty()) {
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
                        if (silent) accountMessage = "Aggiornamento non riuscito: ${error}"
                    } finally {
                        loading = false
                    }
                }
            }

            LaunchedEffect(initialUrl) {
                val url = initialUrl
                if (url.isNullOrBlank() || channels.isNotEmpty()) return@LaunchedEffect
                val cachedPlaylist = runCatching { readPlaylistCache() }.getOrNull()
                if (!cachedPlaylist.isNullOrBlank()) {
                    val parsed = withContext(Dispatchers.Default) {
                        runCatching { parseM3u(cachedPlaylist, url) }.getOrNull()
                    }
                    if (parsed != null) {
                        channels = parsed.filterNot { it.isAdult() }
                        loading = false
                        val cachedEpg = runCatching { readEpgCache() }.getOrNull()
                        if (cachedEpg != null) {
                            val parsedEpg = withContext(Dispatchers.Default) { parseXmltv(cachedEpg) }
                            if (parsedEpg.isNotEmpty()) epg = parsedEpg
                        }
                    }
                }
                load(url)
            }

            val epgIndex = remember(epg) { buildEpgIndex(epg) }
            val currentFor: (Channel) -> Programme? = { channel -> currentProgramme(programmesFor(channel, epgIndex), now) }

            val openMedia: (MediaCard) -> Unit = {
                mediaDetail = it
                playbackError = ""
            }

            fun startPlayback(media: MediaCard, season: Int = 1, episode: Int = 1) {
                mediaDetail = media
                playbackError = ""
                val resume = watch[watchKey(media.id, season, episode)]?.position ?: 0L
                scope.launch {
                    resolving = true
                    playbackError = ""
                    val stream = runCatching {
                        resolveVodStream(media.mediaType, media.id, season, episode)
                    }.getOrNull()
                    resolving = false
                    if (stream != null && mediaDetail?.id == media.id) {
                        playback = VodPlayback(media, stream, season, episode, resume)
                    } else if (stream == null && mediaDetail?.id == media.id) {
                        playbackError = "Stream non disponibile per questo titolo. Riprova tra poco."
                    }
                }
            }

            fun recordProgress(playback: VodPlayback, position: Long, duration: Long) {
                if (duration <= 0) return
                val key = watchKey(playback.media.id, playback.season, playback.episode)
                val next = watch.toMutableMap()
                if (position < 10_000L || position >= duration * 0.94) {
                    next.remove(key)
                } else {
                    next[key] = WatchItem(
                        media = playback.media,
                        season = playback.season,
                        episode = playback.episode,
                        position = position,
                        duration = duration,
                        updatedAt = nowMillis(),
                    )
                }
                if (next != watch) {
                    watch = next
                    onProgressChanged(encodeWatch(next))
                }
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

            HandleExternalPlayerClose {
                playback = null
                selected = null
            }

            when {
                playback != null -> {
                    val current = playback!!
                    VodPlayerScreen(
                        playback = current,
                        onClose = { playback = null },
                        onProgress = { position, duration -> recordProgress(current, position, duration) },
                        onNext = if (current.media.mediaType == MediaType.TV) {
                            {
                                playback = null
                                startPlayback(current.media, current.season, current.episode + 1)
                            }
                        } else null,
                    )
                }
                selected != null -> PlayerScreen(selected!!, currentFor(selected!!), onClose = { selected = null })
                mediaDetail != null -> MediaDetailScreen(
                    media = mediaDetail!!,
                    tmdb = tmdb,
                    resolving = resolving,
                    error = playbackError,
                    onClose = { mediaDetail = null; playbackError = "" },
                    onPlay = { season, episode -> startPlayback(mediaDetail!!, season, episode) },
                    onOpenMedia = openMedia,
                )
                channels.isEmpty() && loading -> LoadingScreen()
                pairing -> PairingScreen(
                    onClose = { pairing = false },
                    onReceived = { url ->
                        pairing = false
                        load(url)
                    },
                )
                channels.isEmpty() -> ImportScreen(initialUrl.orEmpty(), loading, error, ::load, onQr = { pairing = true })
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
                    onPlayMedia = { startPlayback(it) },
                    continueItems = watch.values.sortedByDescending { it.updatedAt },
                    onResume = { startPlayback(it.media, it.season, it.episode) },
                    playlistUrl = playlistUrl,
                    loading = loading,
                    accountMessage = accountMessage,
                    onRefresh = { load(playlistUrl, silent = true) },
                    onQr = { pairing = true },
                    query = query,
                    onQuery = { query = it },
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
    onPlayMedia: (MediaCard) -> Unit,
    continueItems: List<WatchItem>,
    onResume: (WatchItem) -> Unit,
    playlistUrl: String,
    loading: Boolean,
    accountMessage: String,
    onRefresh: () -> Unit,
    onQr: () -> Unit,
    query: String,
    onQuery: (String) -> Unit,
    onTab: (Tab) -> Unit,
    onGroup: (String) -> Unit,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onChangeList: () -> Unit,
) {
    val homeListState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val compact = maxWidth < 700.dp
        val wide = maxWidth >= 900.dp
        if (compact) {
            MobileMain(
                channels = channels,
                favorites = favorites,
                currentFor = currentFor,
                movies = movies,
                series = series,
                movieGenres = movieGenres,
                seriesGenres = seriesGenres,
                vodLoading = vodLoading,
                tmdb = tmdb,
                continueItems = continueItems,
                tab = tab,
                group = group,
                query = query,
                playlistUrl = playlistUrl,
                loading = loading,
                accountMessage = accountMessage,
                onTab = onTab,
                onGroup = onGroup,
                onPlay = onPlay,
                onFavorite = onFavorite,
                onOpenMedia = onOpenMedia,
                onPlayMedia = onPlayMedia,
                onResume = onResume,
                onQuery = onQuery,
                onRefresh = onRefresh,
                onChangeList = onChangeList,
                onQr = onQr,
            )
        } else {
        Row(Modifier.fillMaxSize()) {
            if (wide) Rail(tab, onTab, onChangeList)
            Column(Modifier.weight(1f).fillMaxHeight()) {
                if (!wide && !compact) MobileNav(tab, onTab)
                TopSearchBar(
                    query = query,
                    onOpenSearch = { onTab(Tab.SEARCH) },
                    onFocused = { scope.launch { homeListState.animateScrollToItem(0) } },
                    accountActive = tab == Tab.ACCOUNT,
                    onAccount = { onTab(Tab.ACCOUNT) },
                )
                Box(Modifier.weight(1f)) {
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
                        onPlayMedia = onPlayMedia,
                        continueItems = continueItems,
                        onResume = onResume,
                        onChangeList = onChangeList,
                        listState = homeListState,
                    ) {
                        onGroup(ALL_GROUP)
                        onTab(Tab.LIVE)
                    }
                    Tab.LIVE -> LiveContent(channels, favorites, group, currentFor, onPlay, onFavorite, onGroup)
                    Tab.CONTINUE -> ContinueContent(continueItems, onResume)
                    Tab.ACCOUNT -> AccountContent(
                        playlistUrl = playlistUrl,
                        channelCount = channels.size,
                        favoriteCount = favorites.size,
                        continueCount = continueItems.size,
                        loading = loading,
                        message = accountMessage,
                        onRefresh = onRefresh,
                        onChangeList = onChangeList,
                        onQr = onQr,
                    )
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
                    Tab.SEARCH -> SearchContent(
                        channels = channels,
                        favorites = favorites,
                        currentFor = currentFor,
                        movies = movies,
                        series = series,
                        query = query,
                        onQuery = onQuery,
                        tmdb = tmdb,
                        onPlay = onPlay,
                        onFavorite = onFavorite,
                        onOpenMedia = onOpenMedia,
                    )
                    Tab.LIST -> FavoritesContent(channels, favorites, currentFor, onPlay, onFavorite)
                }
            }
        }
        }
    }
}
}

@Composable
private fun TopSearchBar(
    query: String,
    onOpenSearch: () -> Unit,
    onFocused: () -> Unit,
    accountActive: Boolean,
    onAccount: () -> Unit,
) {
    Box(Modifier.fillMaxWidth().height(54.dp).padding(horizontal = 20.dp)) {
        Row(
            Modifier.align(Alignment.Center).widthIn(max = 640.dp).fillMaxWidth(0.60f).height(36.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(Panel)
                .border(1.dp, Line, RoundedCornerShape(999.dp))
                .onFocusChanged { if (it.isFocused) onFocused() }
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onOpenSearch)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Default.Search, null, tint = TextMuted, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                query.ifBlank { "Cerca canali, film e serie…" },
                color = if (query.isBlank()) TextMuted else TextMain,
                fontSize = 12.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        val interaction = remember { MutableInteractionSource() }
        val focused by interaction.collectIsFocusedAsState()
        Box(
            Modifier.align(Alignment.CenterEnd).size(34.dp).clip(CircleShape)
                .background(if (focused) Color.White else if (accountActive) Panel2 else Panel)
                .border(1.dp, if (focused) Color.White else if (accountActive) Teal else Line, CircleShape)
                .clickable(interactionSource = interaction, indication = null, onClick = onAccount),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Default.Person,
                contentDescription = "Account",
                tint = if (focused) Color(0xFF050507) else TextMain,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

@Composable
private fun Rail(tab: Tab, onTab: (Tab) -> Unit, onChangeList: () -> Unit) {
    Column(
        Modifier.width(96.dp).fillMaxHeight().background(Brush.verticalGradient(listOf(Panel, Ink))).padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CostanzoLogo(36.dp)
        Text("IPTV", color = TextMain, fontSize = 8.5.sp, fontWeight = FontWeight.Black, letterSpacing = 1.6.sp, modifier = Modifier.padding(top = 4.dp, bottom = 8.dp))
        val windowFocused = LocalWindowInfo.current.isWindowFocused
        val activeFocus = remember { FocusRequester() }
        LaunchedEffect(tab, windowFocused) {
            if (windowFocused) {
                delay(180)
                runCatching { activeFocus.requestFocus() }
            }
        }
        NAV_ITEMS.forEach { item ->
            RailItem(
                item = item,
                active = tab == item.tab,
                modifier = if (tab == item.tab) Modifier.focusRequester(activeFocus) else Modifier,
            ) { onTab(item.tab) }
        }
    }
}

@Composable
private fun RailItem(item: NavItem, active: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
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
        modifier.fillMaxWidth().padding(vertical = 1.dp)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(11.dp))
            .background(background)
            .border(1.dp, if (focused) Color.White else Color.Transparent, RoundedCornerShape(11.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(vertical = 5.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Icon(item.icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
            Text(item.label, color = tint, fontSize = 8.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
        if (active && !focused) {
            Box(
                Modifier.align(Alignment.CenterStart).padding(start = 3.dp)
                    .width(3.dp).height(20.dp).clip(RoundedCornerShape(2.dp)).background(Teal),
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
        lazyItems(MOBILE_NAV_ITEMS) { item ->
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
    onPlayMedia: (MediaCard) -> Unit,
    continueItems: List<WatchItem>,
    onResume: (WatchItem) -> Unit,
    onChangeList: () -> Unit,
    listState: LazyListState,
    onSeeAll: () -> Unit,
) {
    val liveRow = remember(channels) { mixChannels(channels, 10) }
    val mixed = remember(movies, series) { mixMedia(movies, series, 16) }
    LazyColumn(state = listState, modifier = Modifier.fillMaxSize()) {
        item { MovieHero(movies, onOpenMedia, onPlayMedia, onChangeList, onSeeAll) }
        if (liveRow.isNotEmpty()) item { Shelf("Dirette", liveRow, favorites, currentFor, onPlay, onFavorite) }
        if (continueItems.isNotEmpty()) item { ContinueShelf(continueItems.take(12), onResume) }
        if (mixed.isNotEmpty()) item { MediaShelf("Film e Serie", mixed, onOpenMedia) }
        if (movies.isNotEmpty()) item { MediaShelf("Film del momento", movies.take(16), onOpenMedia) }
        if (series.isNotEmpty()) item { MediaShelf("Serie del momento", series.take(16), onOpenMedia) }
        item { Shelf("Tutte le dirette", channels.take(18), favorites, currentFor, onPlay, onFavorite) }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

private fun mixChannels(channels: List<Channel>, limit: Int): List<Channel> {
    val groups = channels.groupBy { it.group }.values.map { it.iterator() }
    val mixed = mutableListOf<Channel>()
    var added = true
    while (mixed.size < limit && added) {
        added = false
        for (iterator in groups) {
            if (iterator.hasNext()) {
                mixed.add(iterator.next())
                added = true
                if (mixed.size >= limit) break
            }
        }
    }
    return mixed
}

@Composable
private fun MovieHero(
    movies: List<MediaCard>,
    onOpenMedia: (MediaCard) -> Unit,
    onPlayMedia: (MediaCard) -> Unit,
    onChangeList: () -> Unit,
    onSeeAll: () -> Unit,
) {
    val items = remember(movies) { movies.take(6) }
    var index by remember(items) { mutableStateOf(0) }
    LaunchedEffect(items) {
        if (items.size <= 1) return@LaunchedEffect
        while (true) {
            delay(7_000)
            index = (index + 1) % items.size
        }
    }
    val media = items.getOrNull(index)
    Box(
        Modifier.fillMaxWidth().height(330.dp).background(
            Brush.linearGradient(listOf(Color(0xFF2A0A0D), Color(0xFF0A0A0C), Ink)),
        ),
    ) {
        Crossfade(targetState = media?.backdrop ?: media?.poster, label = "heroBackdrop") { image ->
            if (image != null) {
                NetImage(
                    model = image,
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                    alpha = 0.82f,
                )
            }
        }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xE6050507), Color(0x99050507), Color(0x00050507)))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0x00050507), Color(0x22050507), Color(0xD9050507), Ink))))
        Column(Modifier.align(Alignment.BottomStart).padding(horizontal = 34.dp, vertical = 22.dp).widthIn(max = 760.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("IN EVIDENZA", color = Teal, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.6.sp)
                Spacer(Modifier.width(10.dp))
                Text(
                    if (media?.mediaType == MediaType.TV) "SERIE TV" else "FILM",
                    color = TextMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Spacer(Modifier.height(6.dp))
            Text(
                media?.title ?: "Costanzo IPTV",
                color = TextMain,
                fontSize = 38.sp,
                fontWeight = FontWeight.Black,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                media?.year?.let { Text(it, color = TextMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                media?.rating?.let {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Star, null, tint = Gold, modifier = Modifier.size(13.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(ratingLabel(it), color = Gold, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(
                media?.overview ?: "Sto caricando il catalogo…",
                color = Color(0xFFD6D6DC),
                fontSize = 13.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                if (media != null) {
                    GradientButton("Riproduci") { onPlayMedia(media) }
                    PillButton("Dettagli", icon = Icons.Default.Info) { onOpenMedia(media) }
                }
                TextButton(onClick = onSeeAll) { Text("Tutte le dirette", color = TextMuted) }
                TextButton(onClick = onChangeList) { Text("Cambia lista", color = TextMuted) }
            }
        }
        if (items.size > 1) {
            Row(
                Modifier.align(Alignment.BottomEnd).padding(26.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                items.indices.forEach { i ->
                    Box(
                        Modifier.width(if (i == index) 22.dp else 8.dp).height(4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(if (i == index) Teal else Color(0x66FFFFFF)),
                    )
                }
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
private fun ContinueShelf(items: List<WatchItem>, onResume: (WatchItem) -> Unit) {
    if (items.isEmpty()) return
    Column(Modifier.padding(top = 14.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 26.dp), verticalAlignment = Alignment.Bottom) {
            Text("Continua a guardare", color = TextMain, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(8.dp))
            Text("${items.size} titoli", color = TextMuted, fontSize = 11.sp)
        }
        Spacer(Modifier.height(6.dp))
        LazyRow(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            lazyItems(items) { item ->
                ContinueCard(item, Modifier.width(148.dp)) { onResume(item) }
            }
        }
    }
}

@Composable
private fun ContinueCard(item: WatchItem, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.06f else 1f, label = "continueFocus")
    Column(modifier) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(2f / 3f)
                .graphicsLayer { scaleX = scale; scaleY = scale }
                .clip(RoundedCornerShape(12.dp))
                .background(Panel2)
                .border(if (focused) 2.dp else 1.dp, if (focused) Color.White else Line, RoundedCornerShape(12.dp))
                .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        ) {
            if (item.media.poster != null) {
                NetImage(
                    model = item.media.poster,
                    contentDescription = item.media.title,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
            }
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0x44000000), Color(0xF207070A)))))
            if (item.media.mediaType == MediaType.TV) {
                Text(
                    "S${item.season} · E${item.episode}",
                    color = Color.White,
                    fontSize = 8.sp,
                    fontWeight = FontWeight.Black,
                    modifier = Modifier.align(Alignment.TopEnd).padding(6.dp)
                        .clip(RoundedCornerShape(4.dp)).background(Blue).padding(horizontal = 5.dp, vertical = 2.dp),
                )
            }
            Text(
                item.media.title,
                color = Color.White,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.align(Alignment.BottomStart).padding(8.dp),
            )
            if (focused) {
                Box(
                    Modifier.align(Alignment.Center).size(40.dp).clip(CircleShape).background(Color(0xE6FFFFFF)),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF050507)) }
            }
        }
        Spacer(Modifier.height(4.dp))
        Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) {
            Box(Modifier.fillMaxWidth(item.fraction).height(3.dp).background(Blue))
        }
        Spacer(Modifier.height(3.dp))
        Text("Riprendi", color = Teal, fontSize = 9.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun ContinueContent(items: List<WatchItem>, onResume: (WatchItem) -> Unit) {
    Column(Modifier.fillMaxSize().padding(26.dp)) {
        Text("CONTINUA A GUARDARE", color = Teal, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.6.sp)
        Text("Continua a guardare", color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
        Text("${items.size} titoli iniziati", color = TextMuted, fontSize = 12.sp)
        Spacer(Modifier.height(14.dp))
        if (items.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Non hai ancora iniziato nessun film o serie.", color = TextMuted, fontSize = 14.sp)
            }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(170.dp),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(16.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                gridItems(items) { item -> ContinueCard(item) { onResume(item) } }
            }
        }
    }
}

@Composable
private fun AccountContent(
    playlistUrl: String,
    channelCount: Int,
    favoriteCount: Int,
    continueCount: Int,
    loading: Boolean,
    message: String,
    onRefresh: () -> Unit,
    onChangeList: () -> Unit,
    onQr: () -> Unit,
) {
    Column(Modifier.fillMaxSize().padding(26.dp)) {
        Text("ACCOUNT", color = Teal, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.6.sp)
        Text("Il tuo account", color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
        Text("Lista, aggiornamenti e collegamento da telefono.", color = TextMuted, fontSize = 12.sp)
        Spacer(Modifier.height(18.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            AccountCard("Lista collegata", Modifier.weight(1f)) {
                Text(
                    playlistUrl.ifBlank { "Nessuna lista collegata" },
                    color = TextMain,
                    fontSize = 11.5.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    "$channelCount canali · $favoriteCount preferiti · $continueCount in corso",
                    color = TextMuted,
                    fontSize = 10.5.sp,
                )
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    GradientButton(if (loading) "Aggiorno…" else "Aggiorna lista", loading = loading) {
                        if (!loading) onRefresh()
                    }
                    PillButton("Cambia lista", Icons.Default.Edit, onChangeList)
                }
            }
            AccountCard("Collega da telefono", Modifier.weight(1f)) {
                Text(
                    "Apri il QR sul telefono, incolla il link M3U e invia. Telefono e TV devono essere sulla stessa Wi-Fi.",
                    color = TextMuted,
                    fontSize = 11.5.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(14.dp))
                GradientButton("Mostra QR") { onQr() }
            }
        }
        if (message.isNotBlank()) {
            Spacer(Modifier.height(14.dp))
            Text(message, color = Teal, fontSize = 12.sp)
        }
        Spacer(Modifier.weight(1f))
        Text("Costanzo IPTV 1.0.0 · le liste restano sul dispositivo", color = TextMuted, fontSize = 10.5.sp)
    }
}

@Composable
private fun AccountCard(title: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(16.dp)).background(Panel)
            .border(1.dp, Line, RoundedCornerShape(16.dp)).padding(18.dp),
    ) {
        Text(title, color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        content()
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
            NetImage(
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
    val windowFocused = LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(selectedGroup, windowFocused) {
        if (windowFocused) {
            delay(160)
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
    movies: List<MediaCard>,
    series: List<MediaCard>,
    query: String,
    onQuery: (String) -> Unit,
    tmdb: TmdbClient,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onOpenMedia: (MediaCard) -> Unit,
) {
    val normalized = query.trim().lowercase()
    val channelResults = remember(channels, normalized) {
        if (normalized.isBlank()) emptyList() else channels.filter {
            it.name.lowercase().contains(normalized) || it.group.lowercase().contains(normalized)
        }
    }
    val localMedia = remember(movies, series, normalized) {
        if (normalized.isBlank()) emptyList() else (movies + series)
            .filter { it.title.lowercase().contains(normalized) }
            .distinctBy { it.id }
    }
    var mediaResults by remember(query) { mutableStateOf<List<MediaCard>>(emptyList()) }
    var searching by remember(query) { mutableStateOf(false) }

    LaunchedEffect(query) {
        val term = query.trim()
        if (term.length < 2) {
            mediaResults = emptyList()
            searching = false
            return@LaunchedEffect
        }
        searching = true
        delay(350)
        mediaResults = runCatching { tmdb.search(term) }
            .getOrDefault(emptyList())
            .distinctBy { it.id }
            .take(24)
        searching = false
    }

    val shownMedia = if (mediaResults.isNotEmpty()) mediaResults else localMedia.take(18)

    Column(Modifier.fillMaxSize().padding(26.dp)) {
        Text("Cerca", color = TextMain, fontSize = 30.sp, fontWeight = FontWeight.Black)
        Spacer(Modifier.height(10.dp))
        val fieldFocus = remember { FocusRequester() }
        LaunchedEffect(Unit) { delay(180); runCatching { fieldFocus.requestFocus() } }
        OutlinedTextField(
            value = query,
            onValueChange = onQuery,
            singleLine = true,
            placeholder = { Text("Cerca canali, film e serie…") },
            modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth().focusRequester(fieldFocus),
        )
        Spacer(Modifier.height(10.dp))
        Text(
            if (normalized.isBlank()) "Scrivi per cercare tra canali, film e serie." else "Risultati per “${query.trim()}”",
            color = TextMuted,
            fontSize = 12.sp,
        )
        Spacer(Modifier.height(14.dp))
        if (normalized.isBlank()) return@Column
        if (searching && shownMedia.isEmpty()) {
            Text("Cerco nel catalogo…", color = TextMuted, fontSize = 12.sp)
            Spacer(Modifier.height(6.dp))
        }
        if (shownMedia.isNotEmpty()) {
            Text("Film e Serie", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                lazyItems(shownMedia) { media ->
                    MediaPosterTile(media, Modifier.width(132.dp)) { onOpenMedia(media) }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
        if (channelResults.isNotEmpty()) {
            Text("Canali (${channelResults.size})", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            LazyVerticalGrid(
                columns = GridCells.Adaptive(210.dp),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                gridItems(channelResults) { channel ->
                    ChannelTile(
                        channel = channel,
                        current = currentFor(channel),
                        favorite = channel.id in favorites,
                        onFavorite = { onFavorite(channel.id) },
                        onClick = { onPlay(channel) },
                    )
                }
            }
        } else if (shownMedia.isEmpty() && !searching) {
            Text("Nessun risultato per “${query.trim()}”.", color = TextMuted, fontSize = 13.sp)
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
    var page by remember(type) { mutableStateOf(1) }
    var loadingMore by remember(type) { mutableStateOf(false) }
    val gridState = rememberLazyGridState()
    val scope = rememberCoroutineScope()

    LaunchedEffect(initial) { if (initial.isNotEmpty() && items.isEmpty()) items = initial }

    fun loadPage(nextPage: Int, genre: Int?, replace: Boolean) {
        if (replace) busy = true else loadingMore = true
        scope.launch {
            val result = runCatching {
                if (genre == null) tmdb.popular(type, nextPage) else tmdb.discover(type, genre, nextPage)
            }.getOrDefault(emptyList())
            if (result.isNotEmpty()) {
                items = if (replace) result else (items + result).distinctBy { it.id }
                page = nextPage
            }
            busy = false
            loadingMore = false
        }
    }

    fun selectGenre(id: Int?) {
        selectedGenre = id
        items = emptyList()
        page = 1
        loadPage(1, id, replace = true)
    }

    LaunchedEffect(gridState, items.size, selectedGenre, busy, loadingMore) {
        snapshotFlow { gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1 }
            .collect { last ->
                if (!busy && !loadingMore && items.isNotEmpty() && page < 500 && last >= items.size - 8) {
                    loadPage(page + 1, selectedGenre, replace = false)
                }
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
                state = gridState,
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
    tmdb: TmdbClient,
    resolving: Boolean,
    error: String,
    onClose: () -> Unit,
    onPlay: (season: Int, episode: Int) -> Unit,
    onOpenMedia: (MediaCard) -> Unit,
) {
    val isTv = media.mediaType == MediaType.TV
    val focus = remember { FocusRequester() }
    val windowFocused = LocalWindowInfo.current.isWindowFocused
    var seasons by remember(media.id) { mutableStateOf<List<TmdbSeason>>(emptyList()) }
    var episodes by remember(media.id) { mutableStateOf<List<TmdbEpisode>>(emptyList()) }
    var selectedSeason by remember(media.id) { mutableStateOf(1) }
    var selectedEpisode by remember(media.id) { mutableStateOf(1) }
    var loadingEpisodes by remember(media.id) { mutableStateOf(isTv) }
    var related by remember(media.id) { mutableStateOf<List<MediaCard>>(emptyList()) }
    var info by remember(media.id) { mutableStateOf<TmdbDetail?>(null) }
    var cast by remember(media.id) { mutableStateOf<List<TmdbCast>>(emptyList()) }
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    LaunchedEffect(media.id) {
        related = runCatching { tmdb.recommendations(media.mediaType, media.id) }
            .getOrDefault(emptyList())
            .filter { it.id != media.id }
            .take(16)
        info = tmdb.detail(media.mediaType, media.id)
        cast = tmdb.credits(media.mediaType, media.id)
    }

    LaunchedEffect(media.id, windowFocused) {
        if (windowFocused) {
            delay(220)
            runCatching { focus.requestFocus() }
        }
    }

    LaunchedEffect(media.id, isTv) {
        if (!isTv) return@LaunchedEffect
        loadingEpisodes = true
        val loaded = runCatching { tmdb.tvSeasons(media.id) }.getOrDefault(emptyList())
        seasons = loaded
        val first = loaded.firstOrNull()?.seasonNumber ?: 1
        selectedSeason = first
        val eps = runCatching { tmdb.seasonEpisodes(media.id, first) }.getOrDefault(emptyList())
        episodes = eps
        selectedEpisode = eps.firstOrNull()?.episodeNumber ?: 1
        loadingEpisodes = false
    }

    fun chooseSeason(number: Int) {
        if (number == selectedSeason && episodes.isNotEmpty()) return
        selectedSeason = number
        selectedEpisode = 1
        loadingEpisodes = true
        scope.launch {
            val eps = runCatching { tmdb.seasonEpisodes(media.id, number) }.getOrDefault(emptyList())
            episodes = eps
            selectedEpisode = eps.firstOrNull()?.episodeNumber ?: 1
            loadingEpisodes = false
        }
    }

    Box(Modifier.fillMaxSize().background(Ink)) {
        if (media.backdrop != null) {
            NetImage(
                model = media.backdrop,
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
                alpha = 0.4f,
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xF0050507), Color(0xCC050507), Color(0xF0050507)))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0x99050507), Ink))))
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val compact = maxWidth < 700.dp
            Column(
                Modifier.fillMaxSize().verticalScroll(scrollState)
                    .statusBarsPadding().navigationBarsPadding()
                    .padding(horizontal = if (compact) 18.dp else 42.dp, vertical = 26.dp),
            ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(
                    onClick = onClose,
                    modifier = Modifier.focusRequester(focus).onFocusChanged {
                        if (it.isFocused) scope.launch { scrollState.animateScrollTo(0) }
                    },
                ) { Text("‹ Indietro", color = TextMain) }
                Spacer(Modifier.weight(1f))
                Text(
                    if (isTv) "SERIE TV" else "FILM",
                    color = Teal,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Black,
                    letterSpacing = 2.4.sp,
                )
            }
            Spacer(Modifier.height(if (compact) 4.dp else 20.dp))
            Row(verticalAlignment = Alignment.Bottom) {
                if (!compact && media.poster != null) {
                    NetImage(
                        model = media.poster,
                        contentDescription = media.title,
                        modifier = Modifier.width(132.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(12.dp)),
                        contentScale = ContentScale.Crop,
                    )
                    Spacer(Modifier.width(20.dp))
                }
                Column(Modifier.widthIn(max = 760.dp).then(if (compact) Modifier.fillMaxWidth() else Modifier)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        media.year?.let {
                            Text(it, color = TextMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        media.rating?.let {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Star, null, tint = Gold, modifier = Modifier.size(12.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(ratingLabel(it), color = Gold, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                        info?.runtime?.takeIf { it > 0 }?.let {
                            Text(runtimeLabel(it), color = TextMuted, fontSize = 12.sp)
                        }
                        if (isTv) {
                            info?.numberOfSeasons?.takeIf { it > 0 }?.let {
                                Text("$it stagioni", color = TextMuted, fontSize = 12.sp)
                            }
                        }
                        info?.voteCount?.takeIf { it > 0 }?.let {
                            Text("$it voti", color = TextMuted, fontSize = 11.sp)
                        }
                    }
                    info?.tagline?.takeIf { it.isNotBlank() }?.let {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "“$it”",
                            color = Teal,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontStyle = FontStyle.Italic,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(media.title, color = TextMain, fontSize = if (compact) 27.sp else 34.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    info?.genres?.takeIf { it.isNotEmpty() }?.let { genres ->
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            genres.take(4).forEach { genre ->
                                Text(
                                    genre.name,
                                    color = Color(0xFFD6D6DC),
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clip(RoundedCornerShape(999.dp))
                                        .background(Panel2).padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        media.overview ?: "Sinossi non disponibile per questo titolo.",
                        color = Color(0xFFD0D0D6),
                        fontSize = 12.5.sp,
                        maxLines = if (isTv) 2 else 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        GradientButton(
                            label = when {
                                resolving -> "Preparo lo stream…"
                                isTv -> "Guarda S$selectedSeason · E$selectedEpisode"
                                else -> "Guarda ora"
                            },
                            modifier = Modifier,
                            loading = resolving,
                        ) {
                            if (!resolving) onPlay(selectedSeason, selectedEpisode)
                        }
                        TextButton(onClick = onClose) { Text("Chiudi", color = TextMuted) }
                    }
                    if (error.isNotBlank()) {
                        Spacer(Modifier.height(10.dp))
                        Text(error, color = Color(0xFFFF8A8A), fontSize = 13.sp)
                    }
                    if (cast.isNotEmpty()) {
                        Spacer(Modifier.height(10.dp))
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            lazyItems(cast.take(8)) { person ->
                                Column(Modifier.width(78.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    if (person.profilePath != null) {
                                        NetImage(
                                            model = "https://image.tmdb.org/t/p/w185${person.profilePath}",
                                            contentDescription = person.name,
                                            modifier = Modifier.size(46.dp).clip(CircleShape),
                                            contentScale = ContentScale.Crop,
                                        )
                                        Spacer(Modifier.height(3.dp))
                                    }
                                    Text(person.name, color = TextMain, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    person.character?.takeIf { it.isNotBlank() }?.let {
                                        Text(it, color = TextMuted, fontSize = 8.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (isTv) {
                Spacer(Modifier.height(12.dp))
                Text("Episodi", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Black)
                Spacer(Modifier.height(6.dp))
                if (seasons.isNotEmpty()) {
                    LazyRow(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        contentPadding = PaddingValues(vertical = 2.dp),
                    ) {
                        lazyItems(seasons) { season ->
                            Focusable(
                                Modifier,
                                RoundedCornerShape(999.dp),
                                season.seasonNumber == selectedSeason,
                                { chooseSeason(season.seasonNumber) },
                            ) {
                                Text(
                                    "Stagione ${season.seasonNumber}",
                                    Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                }
                when {
                    loadingEpisodes -> Box(Modifier.fillMaxWidth().height(80.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = Teal, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                    }
                    episodes.isEmpty() -> Text("Nessun episodio disponibile per questa stagione.", color = TextMuted, fontSize = 12.sp)
                    else -> LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(vertical = 4.dp),
                    ) {
                        lazyItems(episodes) { episode ->
                            EpisodeCard(
                                episode = episode,
                                selected = episode.episodeNumber == selectedEpisode,
                                onClick = {
                                    selectedEpisode = episode.episodeNumber
                                    onPlay(selectedSeason, episode.episodeNumber)
                                },
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
            if (related.isNotEmpty()) {
                Text("Contenuti correlati", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Black)
                Spacer(Modifier.height(8.dp))
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    contentPadding = PaddingValues(vertical = 4.dp),
                ) {
                    lazyItems(related) { item ->
                        MediaPosterTile(item, Modifier.width(118.dp)) { onOpenMedia(item) }
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
        }
        }
    }
}

@Composable
private fun EpisodeCard(episode: TmdbEpisode, selected: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.05f else 1f, label = "episodeFocus")
    Column(Modifier.width(174.dp)) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                .graphicsLayer { scaleX = scale; scaleY = scale }
                .clip(RoundedCornerShape(11.dp))
                .background(Panel2)
                .border(if (selected || focused) 2.dp else 1.dp, if (focused) Color.White else if (selected) Teal else Line, RoundedCornerShape(11.dp))
                .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        ) {
            if (episode.stillPath != null) {
                NetImage(
                    model = "https://image.tmdb.org/t/p/w300${episode.stillPath}",
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
            }
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC050507)))))
            Row(
                Modifier.align(Alignment.TopStart).padding(6.dp)
                    .clip(RoundedCornerShape(5.dp)).background(Blue).padding(horizontal = 5.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("E${episode.episodeNumber}", color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Black)
            }
            Text(
                episode.name ?: "Episodio ${episode.episodeNumber}",
                color = Color.White,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.align(Alignment.BottomStart).padding(7.dp),
            )
            if (focused) {
                Box(
                    Modifier.align(Alignment.Center).size(34.dp).clip(CircleShape).background(Color(0xE6FFFFFF)),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF050507)) }
            }
        }
        Spacer(Modifier.height(3.dp))
        Text(
            episode.name ?: "Episodio ${episode.episodeNumber}",
            color = if (selected) Teal else TextMuted,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun VodPlayerScreen(
    playback: VodPlayback,
    onClose: () -> Unit,
    onProgress: (Long, Long) -> Unit,
    onNext: (() -> Unit)?,
) {
    val title = playback.media.title
    val subtitle = if (playback.media.mediaType == MediaType.TV) "Stagione ${playback.season} · Episodio ${playback.episode}" else null
    val channel = remember(playback) {
        Channel(
            id = "vod",
            name = title,
            url = playback.stream.url,
            group = "VOD",
            logo = playback.media.poster,
            userAgent = USER_AGENT,
            referrer = playback.stream.referrer,
            forceHls = true,
            cookie = playback.stream.cookie,
        )
    }
    LandscapePlayer()
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        var fraction by remember(playback) { mutableStateOf(0f) }
        NativeVideoPlayer(
            channel = channel,
            modifier = Modifier.fillMaxSize(),
            startPositionMs = playback.startAt,
            onProgress = { position, duration ->
                if (duration > 0) fraction = (position.toFloat() / duration).coerceIn(0f, 1f)
                onProgress(position, duration)
            },
        )
        Box(
            Modifier.fillMaxWidth().height(170.dp).statusBarsPadding()
                .background(Brush.verticalGradient(listOf(Color(0xE605070C), Color(0x6605070C), Color.Transparent))),
        ) {
            Row(Modifier.padding(horizontal = 24.dp, vertical = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                Column {
                    Text(title, color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    subtitle?.let { Text(it, color = Color(0xFFB9B9C2), fontSize = 12.sp) }
                }
                Spacer(Modifier.weight(1f))
                onNext?.let { next ->
                    TextButton(onClick = next) { Text("Prossimo episodio ›", color = TextMain) }
                }
                TextButton(onClick = onClose) { Text("Chiudi") }
            }
        }
        Box(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().height(4.dp)
                .background(Color(0x33FFFFFF)),
        ) {
            Box(Modifier.fillMaxWidth(fraction).height(4.dp).background(Blue))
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
            .background(Brush.linearGradient(listOf(Color(0xFF1B1216), Color(0xFF070708))))
            .border(if (focused) 2.dp else 1.dp, if (focused) Color.White else Line, RoundedCornerShape(14.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
    ) {
        if (channel.logo != null) {
            NetImage(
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
private fun CostanzoLogo(size: Dp) {
    Canvas(Modifier.size(size)) {
        val stroke = this.size.minDimension * 0.15f
        drawArc(
            color = Blue,
            startAngle = 38f,
            sweepAngle = 284f,
            useCenter = false,
            topLeft = Offset(stroke / 2f, stroke / 2f),
            size = Size(this.size.width - stroke, this.size.height - stroke),
            style = Stroke(width = stroke, cap = StrokeCap.Round),
        )
        val triangle = Path().apply {
            moveTo(this@Canvas.size.width * 0.40f, this@Canvas.size.height * 0.30f)
            lineTo(this@Canvas.size.width * 0.40f, this@Canvas.size.height * 0.70f)
            lineTo(this@Canvas.size.width * 0.72f, this@Canvas.size.height * 0.50f)
            close()
        }
        drawPath(triangle, Color.White)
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
            Icon(icon, null, tint = TextMain, modifier = Modifier.size(16.dp))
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
        Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF1A0A0C), Ink))),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
            CostanzoLogo(72.dp)
            Text("COSTANZO", color = TextMain, fontSize = 38.sp, fontWeight = FontWeight.Black, letterSpacing = 3.sp)
            Text("IPTV", color = Teal, fontSize = 18.sp, fontWeight = FontWeight.Bold, letterSpacing = 8.sp)
            Spacer(Modifier.height(10.dp))
            CircularProgressIndicator(color = Teal, strokeWidth = 3.dp)
            Text("Carico la tua lista…", color = TextMuted, fontSize = 14.sp)
        }
    }
}

@Composable
private fun PairingScreen(onClose: () -> Unit, onReceived: (String) -> Unit) {
    var address by remember { mutableStateOf<String?>(null) }
    DisposableEffect(Unit) {
        address = startListPairingServer { url -> onReceived(url) }
        onDispose { stopListPairingServer() }
    }
    Box(
        Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF1A0A0C), Ink))),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 760.dp).padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("COLLEGA LA LISTA", color = Teal, fontSize = 10.sp, fontWeight = FontWeight.Black, letterSpacing = 2.6.sp)
            Text("Scansiona il QR", color = TextMain, fontSize = 34.sp, fontWeight = FontWeight.Black)
            Text(
                "Apri il QR con il telefono, incolla il link M3U e premi Invia. Telefono e TV devono essere sulla stessa Wi-Fi.",
                color = TextMuted,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
            )
            if (address != null) {
                Box(Modifier.clip(RoundedCornerShape(16.dp)).background(Color.White).padding(14.dp)) {
                    QrCode(address!!, Modifier.size(260.dp))
                }
                Text(address!!, color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            } else {
                Text(
                    "Collegamento non disponibile: controlla la connessione di rete della TV.",
                    color = Color(0xFFFF8A8A),
                    fontSize = 13.sp,
                    textAlign = TextAlign.Center,
                )
            }
            TextButton(onClick = onClose) { Text("Preferisco incollare il link", color = TextMuted) }
        }
    }
}

@Composable
private fun ImportScreen(initialUrl: String, loading: Boolean, error: String, onLoad: (String) -> Unit, onQr: () -> Unit) {
    var url by remember { mutableStateOf(initialUrl) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(100); runCatching { focus.requestFocus() } }
    Box(
        Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF1A0A0C), Ink))),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 720.dp).padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            CostanzoLogo(54.dp)
            Text("COSTANZO", color = Blue, fontSize = 34.sp, fontWeight = FontWeight.Black, letterSpacing = 3.sp)
            Text("IPTV", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, letterSpacing = 9.sp)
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
            TextButton(onClick = onQr) { Text("Collega la lista con QR", color = Teal, fontWeight = FontWeight.SemiBold) }
            if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A8A), fontSize = 13.sp)
        }
    }
}

@Composable
private fun MobileMain(
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    movies: List<MediaCard>,
    series: List<MediaCard>,
    movieGenres: List<Genre>,
    seriesGenres: List<Genre>,
    vodLoading: Boolean,
    tmdb: TmdbClient,
    continueItems: List<WatchItem>,
    tab: Tab,
    group: String,
    query: String,
    playlistUrl: String,
    loading: Boolean,
    accountMessage: String,
    onTab: (Tab) -> Unit,
    onGroup: (String) -> Unit,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onOpenMedia: (MediaCard) -> Unit,
    onPlayMedia: (MediaCard) -> Unit,
    onResume: (WatchItem) -> Unit,
    onQuery: (String) -> Unit,
    onRefresh: () -> Unit,
    onChangeList: () -> Unit,
    onQr: () -> Unit,
) {
    Column(Modifier.fillMaxSize().background(Ink)) {
        MobileTopBar(
            query = query,
            accountActive = tab == Tab.ACCOUNT,
            onSearch = { onTab(Tab.SEARCH) },
            onAccount = { onTab(Tab.ACCOUNT) },
        )
        Box(Modifier.weight(1f)) {
            when (tab) {
                Tab.HOME -> MobileHome(
                    channels = channels,
                    favorites = favorites,
                    currentFor = currentFor,
                    movies = movies,
                    series = series,
                    continueItems = continueItems,
                    onPlay = onPlay,
                    onFavorite = onFavorite,
                    onOpenMedia = onOpenMedia,
                    onPlayMedia = onPlayMedia,
                    onResume = onResume,
                    onSeeAll = { onTab(Tab.LIVE) },
                )
                Tab.LIVE -> MobileLive(channels, favorites, group, currentFor, onPlay, onFavorite, onGroup)
                Tab.MOVIES -> MobileCatalog("Film", "CINEMA A CASA", MediaType.MOVIE, tmdb, movies, movieGenres, vodLoading, onOpenMedia)
                Tab.SERIES -> MobileCatalog("Serie TV", "MARATONE", MediaType.TV, tmdb, series, seriesGenres, vodLoading, onOpenMedia)
                Tab.SEARCH -> SearchContent(
                    channels = channels,
                    favorites = favorites,
                    currentFor = currentFor,
                    movies = movies,
                    series = series,
                    query = query,
                    onQuery = onQuery,
                    tmdb = tmdb,
                    onPlay = onPlay,
                    onFavorite = onFavorite,
                    onOpenMedia = onOpenMedia,
                )
                Tab.CONTINUE -> MobileContinue(continueItems, onResume)
                Tab.LIST -> MobileFavorites(channels, favorites, currentFor, onPlay, onFavorite)
                Tab.ACCOUNT -> MobileAccount(
                    playlistUrl = playlistUrl,
                    channelCount = channels.size,
                    favoriteCount = favorites.size,
                    continueCount = continueItems.size,
                    loading = loading,
                    message = accountMessage,
                    onRefresh = onRefresh,
                    onChangeList = onChangeList,
                    onQr = onQr,
                )
            }
        }
        MobileBottomBar(tab, onTab)
    }
}

@Composable
private fun MobileTopBar(
    query: String,
    accountActive: Boolean,
    onSearch: () -> Unit,
    onAccount: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            Modifier.weight(1f).height(40.dp).clip(RoundedCornerShape(999.dp))
                .background(Panel).border(1.dp, Line, RoundedCornerShape(999.dp))
                .clickable(onClick = onSearch).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Default.Search, contentDescription = "Cerca", tint = TextMuted, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                query.ifBlank { "Cerca canali, film e serie…" },
                color = if (query.isBlank()) TextMuted else TextMain,
                fontSize = 12.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(10.dp))
        Box(
            Modifier.size(36.dp).clip(CircleShape)
                .background(if (accountActive) Panel2 else Panel)
                .border(1.dp, if (accountActive) Teal else Line, CircleShape)
                .clickable(onClick = onAccount),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Default.Person, contentDescription = "Account", tint = TextMain, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun MobileBottomBar(tab: Tab, onTab: (Tab) -> Unit) {
    val items = listOf(
        NavItem(Tab.HOME, "Home", Icons.Default.Home),
        NavItem(Tab.LIVE, "Dirette", Icons.Default.LiveTv),
        NavItem(Tab.MOVIES, "Film", Icons.Default.Movie),
        NavItem(Tab.SERIES, "Serie", Icons.Default.Tv),
        NavItem(Tab.LIST, "Lista", Icons.Default.Bookmark),
    )
    Row(
        Modifier.fillMaxWidth().background(Panel).navigationBarsPadding().padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceEvenly,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        items.forEach { item ->
            val active = tab == item.tab
            Column(
                Modifier.clip(RoundedCornerShape(12.dp)).clickable { onTab(item.tab) }
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Icon(item.icon, contentDescription = item.label, tint = if (active) Teal else TextMuted, modifier = Modifier.size(22.dp))
                Text(item.label, color = if (active) Teal else TextMuted, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun MobileHome(
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    movies: List<MediaCard>,
    series: List<MediaCard>,
    continueItems: List<WatchItem>,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
    onOpenMedia: (MediaCard) -> Unit,
    onPlayMedia: (MediaCard) -> Unit,
    onResume: (WatchItem) -> Unit,
    onSeeAll: () -> Unit,
) {
    val featured = movies.firstOrNull()
    val liveShelf = remember(channels) { mixChannels(channels, 12) }
    val mixed = remember(movies, series) { mixMedia(movies, series, 12) }
    LazyColumn(Modifier.fillMaxSize()) {
        item { MobileHero(featured, onPlayMedia, onOpenMedia) }
        if (continueItems.isNotEmpty()) item { MobileContinueShelf(continueItems.take(12), onResume) }
        if (liveShelf.isNotEmpty()) item { MobileLiveShelf("Dirette", liveShelf, currentFor, onPlay, onSeeAll) }
        if (mixed.isNotEmpty()) item { MobilePosterShelf("Film e Serie", mixed, onOpenMedia) }
        if (movies.isNotEmpty()) item { MobilePosterShelf("Film", movies.take(14), onOpenMedia) }
        if (series.isNotEmpty()) item { MobilePosterShelf("Serie", series.take(14), onOpenMedia) }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun MobileHero(media: MediaCard?, onPlay: (MediaCard) -> Unit, onDetails: (MediaCard) -> Unit) {
    Box(Modifier.fillMaxWidth().height(260.dp).background(Brush.linearGradient(listOf(Color(0xFF2A0A0D), Ink)))) {
        if (media != null) {
            NetImage(
                model = media.backdrop ?: media.poster,
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
                alpha = 0.8f,
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0x11050507), Color(0x66050507), Ink))))
        Column(Modifier.align(Alignment.BottomStart).padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("IN EVIDENZA", color = Teal, fontSize = 9.sp, fontWeight = FontWeight.Black, letterSpacing = 2.2.sp)
                Spacer(Modifier.width(8.dp))
                Text(if (media?.mediaType == MediaType.TV) "SERIE" else "FILM", color = TextMuted, fontSize = 10.sp)
            }
            Spacer(Modifier.height(4.dp))
            Text(
                media?.title ?: "Costanzo IPTV",
                color = TextMain,
                fontSize = 24.sp,
                fontWeight = FontWeight.Black,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                media?.year?.let { Text(it, color = TextMuted, fontSize = 11.sp) }
                media?.rating?.let {
                    Icon(Icons.Default.Star, null, tint = Gold, modifier = Modifier.size(11.dp))
                    Text(ratingLabel(it), color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (media != null) {
                    GradientButton("Riproduci") { onPlay(media) }
                    PillButton("Dettagli", Icons.Default.Info) { onDetails(media) }
                } else {
                    Text("Carico il catalogo…", color = TextMuted, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun MobilePosterShelf(title: String, items: List<MediaCard>, onOpen: (MediaCard) -> Unit) {
    Column(Modifier.padding(top = 16.dp)) {
        Text(title, color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 16.dp))
        Spacer(Modifier.height(8.dp))
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            lazyItems(items) { media -> MediaPosterTile(media, Modifier.width(110.dp)) { onOpen(media) } }
        }
    }
}

@Composable
private fun MobileContinueShelf(items: List<WatchItem>, onResume: (WatchItem) -> Unit) {
    Column(Modifier.padding(top = 16.dp)) {
        Text("Continua a guardare", color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 16.dp))
        Spacer(Modifier.height(8.dp))
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            lazyItems(items) { item -> ContinueCard(item, Modifier.width(108.dp)) { onResume(item) } }
        }
    }
}

@Composable
private fun MobileLiveShelf(
    title: String,
    channels: List<Channel>,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onSeeAll: () -> Unit,
) {
    Column(Modifier.padding(top = 16.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onSeeAll) { Text("Tutte", color = TextMuted, fontSize = 11.sp) }
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            lazyItems(channels) { channel ->
                MobileChannelCard(channel, currentFor(channel), Modifier.width(150.dp)) { onPlay(channel) }
            }
        }
    }
}

@Composable
private fun MobileChannelCard(channel: Channel, current: Programme?, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(modifier) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(12.dp))
                .background(Brush.linearGradient(listOf(Color(0xFF1B1216), Color(0xFF070708))))
                .clickable(onClick = onClick),
        ) {
            if (channel.logo != null) {
                NetImage(
                    model = channel.logo,
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize().padding(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 10.dp),
                    contentScale = ContentScale.Fit,
                )
            }
            Row(Modifier.align(Alignment.TopStart).padding(6.dp)) { LiveBadge() }
        }
        Spacer(Modifier.height(5.dp))
        Text(channel.name, color = TextMain, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(current?.title ?: channel.group, color = TextMuted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun MobileLive(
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
    Column(Modifier.fillMaxSize()) {
        Text("Dirette", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp))
        Text("${visible.size} canali", color = TextMuted, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 16.dp))
        Spacer(Modifier.height(8.dp))
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            lazyItems(groups) { (name, list) ->
                Focusable(Modifier, RoundedCornerShape(999.dp), name == selectedGroup, { onGroup(name) }) {
                    Text("${groupLabel(name)} (${list.size})", Modifier.padding(horizontal = 12.dp, vertical = 7.dp), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Spacer(Modifier.height(6.dp))
        LazyColumn(Modifier.weight(1f)) {
            lazyItems(visible) { channel ->
                MobileChannelRow(channel, currentFor(channel), channel.id in favorites, { onFavorite(channel.id) }, { onPlay(channel) })
                Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
            }
        }
    }
}

@Composable
private fun MobileChannelRow(
    channel: Channel,
    current: Programme?,
    favorite: Boolean,
    onFavorite: () -> Unit,
    onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(width = 62.dp, height = 40.dp).clip(RoundedCornerShape(8.dp))
                .background(Brush.linearGradient(listOf(Color(0xFF1B1216), Color(0xFF070708)))),
            contentAlignment = Alignment.Center,
        ) {
            if (channel.logo != null) {
                NetImage(model = channel.logo, contentDescription = null, modifier = Modifier.fillMaxSize().padding(6.dp), contentScale = ContentScale.Fit)
            }
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LiveBadge()
                Spacer(Modifier.width(4.dp))
                Text(channel.name, color = TextMain, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text(current?.title ?: channel.group, color = TextMuted, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            current?.let {
                Text("${timeLabel(it.start)} · ${timeLabel(it.stop)}", color = Color(0xFF7F8798), fontSize = 9.sp)
            }
        }
        IconButton(onClick = onFavorite, modifier = Modifier.size(36.dp)) {
            Icon(Icons.Default.Star, null, tint = if (favorite) Gold else Color(0x66FFFFFF), modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun MobileCatalog(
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
    var page by remember(type) { mutableStateOf(1) }
    var busy by remember(type) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(initial) { if (initial.isNotEmpty() && items.isEmpty()) items = initial }

    fun load(nextPage: Int, genre: Int?, replace: Boolean) {
        busy = true
        scope.launch {
            val result = runCatching {
                if (genre == null) tmdb.popular(type, nextPage) else tmdb.discover(type, genre, nextPage)
            }.getOrDefault(emptyList())
            if (result.isNotEmpty()) {
                items = if (replace) result else (items + result).distinctBy { it.id }
                page = nextPage
            }
            busy = false
        }
    }

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 10.dp), verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text(eyebrow, color = Teal, fontSize = 9.sp, fontWeight = FontWeight.Black, letterSpacing = 2.2.sp)
                Text(title, color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Black)
                Text("${items.size} titoli", color = TextMuted, fontSize = 11.sp)
            }
            if (items.isNotEmpty()) {
                TextButton(onClick = { if (!busy) load(page + 1, selectedGenre, false) }) {
                    Text(if (busy) "…" else "Altri", color = Teal, fontSize = 11.sp)
                }
            }
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            item {
                Focusable(Modifier, RoundedCornerShape(999.dp), selectedGenre == null, {
                    selectedGenre = null; items = emptyList(); page = 1; load(1, null, true)
                }) { Text("Tutti", Modifier.padding(horizontal = 12.dp, vertical = 7.dp), fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
            }
            lazyItems(genres) { genre ->
                Focusable(Modifier, RoundedCornerShape(999.dp), selectedGenre == genre.id, {
                    selectedGenre = genre.id; items = emptyList(); page = 1; load(1, genre.id, true)
                }) { Text(genre.name, Modifier.padding(horizontal = 12.dp, vertical = 7.dp), fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
        when {
            (loading || busy) && items.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Teal) }
            items.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Nessun titolo disponibile.", color = TextMuted) }
            else -> LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                gridItems(items) { media -> MediaPosterTile(media) { onOpen(media) } }
            }
        }
    }
}

@Composable
private fun MobileContinue(items: List<WatchItem>, onResume: (WatchItem) -> Unit) {
    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("Continua a guardare", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Black)
        Text("${items.size} titoli", color = TextMuted, fontSize = 11.sp)
        Spacer(Modifier.height(12.dp))
        if (items.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Nessun contenuto iniziato.", color = TextMuted) }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                gridItems(items) { item -> ContinueCard(item) { onResume(item) } }
            }
        }
    }
}

@Composable
private fun MobileFavorites(
    channels: List<Channel>,
    favorites: Set<String>,
    currentFor: (Channel) -> Programme?,
    onPlay: (Channel) -> Unit,
    onFavorite: (String) -> Unit,
) {
    val list = channels.filter { it.id in favorites }
    Column(Modifier.fillMaxSize()) {
        Text("La mia lista", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp))
        Text("${list.size} canali", color = TextMuted, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 16.dp))
        Spacer(Modifier.height(6.dp))
        if (list.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Nessun preferito.", color = TextMuted) }
        } else {
            LazyColumn(Modifier.weight(1f)) {
                lazyItems(list) { channel ->
                    MobileChannelRow(channel, currentFor(channel), true, { onFavorite(channel.id) }, { onPlay(channel) })
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
                }
            }
        }
    }
}

@Composable
private fun MobileAccount(
    playlistUrl: String,
    channelCount: Int,
    favoriteCount: Int,
    continueCount: Int,
    loading: Boolean,
    message: String,
    onRefresh: () -> Unit,
    onChangeList: () -> Unit,
    onQr: () -> Unit,
) {
    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("Il tuo account", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Black)
        Text("Lista, aggiornamenti e collegamento da telefono.", color = TextMuted, fontSize = 11.sp)
        Spacer(Modifier.height(12.dp))
        AccountCard("Lista collegata", Modifier.fillMaxWidth()) {
            Text(playlistUrl.ifBlank { "Nessuna lista collegata" }, color = TextMain, fontSize = 11.5.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(4.dp))
            Text("$channelCount canali · $favoriteCount preferiti · $continueCount in corso", color = TextMuted, fontSize = 10.5.sp)
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                GradientButton(if (loading) "Aggiorno…" else "Aggiorna", loading = loading) { if (!loading) onRefresh() }
                PillButton("Cambia", Icons.Default.Edit, onChangeList)
            }
        }
        Spacer(Modifier.height(12.dp))
        AccountCard("Collega da telefono", Modifier.fillMaxWidth()) {
            Text("Apri il QR sul telefono, incolla il link M3U e invia.", color = TextMuted, fontSize = 11.5.sp)
            Spacer(Modifier.height(12.dp))
            GradientButton("Mostra QR") { onQr() }
        }
        if (message.isNotBlank()) {
            Spacer(Modifier.height(10.dp))
            Text(message, color = Teal, fontSize = 11.5.sp)
        }
        Spacer(Modifier.weight(1f))
        Text("Costanzo IPTV 1.0.0", color = TextMuted, fontSize = 10.sp)
    }
}

@Composable
private fun NetImage(
    model: String?,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Fit,
    alpha: Float = 1f,
) {
    if (!model.isNullOrBlank() && allowRemoteImage(model)) {
        AsyncImage(
            model = model,
            contentDescription = contentDescription,
            modifier = modifier,
            contentScale = contentScale,
            alpha = alpha,
        )
    }
}

@Composable
private fun PlayerScreen(channel: Channel, current: Programme?, onClose: () -> Unit) {
    LandscapePlayer()
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        NativeVideoPlayer(channel, Modifier.fillMaxSize())
        Box(
            Modifier.fillMaxWidth().height(170.dp).statusBarsPadding()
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
