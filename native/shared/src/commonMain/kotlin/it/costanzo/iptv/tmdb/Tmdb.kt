package it.costanzo.iptv.tmdb

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import it.costanzo.iptv.model.MediaCard
import it.costanzo.iptv.model.MediaType
import it.costanzo.iptv.util.nowMillis
import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

private const val TMDB_BASE = "https://api.themoviedb.org/3"
private const val TMDB_KEY = "01f45505f878c38cde9fed9c396f9e9a"
private const val POSTER = "https://image.tmdb.org/t/p/w342"
private const val BACKDROP = "https://image.tmdb.org/t/p/w780"

@Serializable
data class TmdbGenre(val id: Int = 0, val name: String = "")

@Serializable
data class TmdbItem(
    val id: Int = 0,
    val title: String? = null,
    val name: String? = null,
    val overview: String? = null,
    @SerialName("poster_path") val posterPath: String? = null,
    @SerialName("backdrop_path") val backdropPath: String? = null,
    @SerialName("vote_average") val voteAverage: Double = 0.0,
    @SerialName("release_date") val releaseDate: String? = null,
    @SerialName("first_air_date") val firstAirDate: String? = null,
    @SerialName("media_type") val mediaType: String? = null,
)

@Serializable
data class TmdbList(val page: Int = 1, val results: List<TmdbItem> = emptyList(), @SerialName("total_pages") val totalPages: Int = 1)

@Serializable
data class TmdbGenres(val genres: List<TmdbGenre> = emptyList())

@Serializable
data class TmdbSeason(
    val id: Int = 0,
    val name: String? = null,
    @SerialName("season_number") val seasonNumber: Int = 0,
    @SerialName("episode_count") val episodeCount: Int = 0,
    @SerialName("poster_path") val posterPath: String? = null,
    @SerialName("air_date") val airDate: String? = null,
)

@Serializable
data class TmdbTvDetail(val seasons: List<TmdbSeason> = emptyList())

@Serializable
data class TmdbEpisode(
    val id: Int = 0,
    val name: String? = null,
    val overview: String? = null,
    @SerialName("episode_number") val episodeNumber: Int = 0,
    @SerialName("season_number") val seasonNumber: Int = 0,
    @SerialName("still_path") val stillPath: String? = null,
    @SerialName("air_date") val airDate: String? = null,
)

@Serializable
data class TmdbSeasonDetail(val episodes: List<TmdbEpisode> = emptyList())

@Serializable
data class TmdbDetail(
    val id: Int = 0,
    val overview: String? = null,
    val tagline: String? = null,
    val runtime: Int? = null,
    val status: String? = null,
    @SerialName("release_date") val releaseDate: String? = null,
    @SerialName("first_air_date") val firstAirDate: String? = null,
    @SerialName("vote_count") val voteCount: Int = 0,
    val genres: List<TmdbGenre> = emptyList(),
    @SerialName("number_of_seasons") val numberOfSeasons: Int = 0,
    @SerialName("number_of_episodes") val numberOfEpisodes: Int = 0,
)

@Serializable
data class TmdbCast(
    val name: String = "",
    val character: String? = null,
    @SerialName("profile_path") val profilePath: String? = null,
)

@Serializable
data class TmdbCredits(val cast: List<TmdbCast> = emptyList())

data class Genre(val id: Int, val name: String)

private fun TmdbItem.toCard(type: MediaType): MediaCard? {
    val title = title ?: name ?: return null
    return MediaCard(
        id = id,
        mediaType = type,
        title = title,
        year = (releaseDate ?: firstAirDate)?.take(4)?.takeIf { it.isNotBlank() },
        rating = voteAverage.takeIf { it > 0 },
        poster = posterPath?.let { POSTER + it },
        backdrop = backdropPath?.let { BACKDROP + it },
        overview = overview?.takeIf { it.isNotBlank() },
    )
}

private fun typePath(type: MediaType): String = if (type == MediaType.MOVIE) "movie" else "tv"

private fun releasedParams(type: MediaType): Map<String, String> = mapOf(
    "sort_by" to "popularity.desc",
    "vote_count.gte" to "100",
    "include_adult" to "false",
    (if (type == MediaType.MOVIE) "release_date.lte" else "first_air_date.lte") to daysAgoIso(90),
)

private fun daysAgoIso(days: Long): String {
    val date = Instant.fromEpochMilliseconds(nowMillis() - days * 24L * 60L * 60L * 1000L)
        .toLocalDateTime(TimeZone.currentSystemDefault()).date
    return "${date.year}-${date.monthNumber.toString().padStart(2, '0')}-${date.dayOfMonth.toString().padStart(2, '0')}"
}

class TmdbClient(private val client: HttpClient) {
    private suspend fun list(path: String, params: Map<String, String> = emptyMap()): TmdbList =
        client.get(TMDB_BASE + path) {
            parameter("api_key", TMDB_KEY)
            parameter("language", "it-IT")
            params.forEach { (key, value) -> parameter(key, value) }
        }.body()

    suspend fun trending(type: MediaType): List<MediaCard> =
        list("/trending/${typePath(type)}/week").results.mapNotNull { it.toCard(type) }

    suspend fun popular(type: MediaType, page: Int = 1): List<MediaCard> =
        list("/discover/${typePath(type)}", releasedParams(type) + mapOf("page" to page.toString()))
            .results.mapNotNull { it.toCard(type) }

    suspend fun discover(type: MediaType, genre: Int, page: Int = 1): List<MediaCard> =
        list(
            "/discover/${typePath(type)}",
            releasedParams(type) + mapOf("with_genres" to genre.toString(), "page" to page.toString()),
        ).results.mapNotNull { it.toCard(type) }

    suspend fun genres(type: MediaType): List<Genre> =
        client.get(TMDB_BASE + "/genre/${typePath(type)}/list") {
            parameter("api_key", TMDB_KEY)
            parameter("language", "it-IT")
        }.body<TmdbGenres>().genres.map { Genre(it.id, it.name) }

    suspend fun tvSeasons(tmdbId: Int): List<TmdbSeason> =
        client.get("$TMDB_BASE/tv/$tmdbId") {
            parameter("api_key", TMDB_KEY)
            parameter("language", "it-IT")
        }.body<TmdbTvDetail>().seasons.filter { it.seasonNumber > 0 }

    suspend fun seasonEpisodes(tmdbId: Int, season: Int): List<TmdbEpisode> =
        client.get("$TMDB_BASE/tv/$tmdbId/season/$season") {
            parameter("api_key", TMDB_KEY)
            parameter("language", "it-IT")
        }.body<TmdbSeasonDetail>().episodes.filter { it.episodeNumber > 0 }

    suspend fun recommendations(type: MediaType, tmdbId: Int): List<MediaCard> =
        list("/${typePath(type)}/$tmdbId/recommendations", mapOf("page" to "1"))
            .results.mapNotNull { it.toCard(type) }

    suspend fun detail(type: MediaType, tmdbId: Int): TmdbDetail? =
        runCatching {
            client.get("$TMDB_BASE/${typePath(type)}/$tmdbId") {
                parameter("api_key", TMDB_KEY)
                parameter("language", "it-IT")
            }.body<TmdbDetail>()
        }.getOrNull()

    suspend fun credits(type: MediaType, tmdbId: Int): List<TmdbCast> =
        runCatching {
            client.get("$TMDB_BASE/${typePath(type)}/$tmdbId/credits") {
                parameter("api_key", TMDB_KEY)
                parameter("language", "it-IT")
            }.body<TmdbCredits>().cast.take(8)
        }.getOrDefault(emptyList())

    suspend fun search(query: String): List<MediaCard> {
        if (query.isBlank()) return emptyList()
        return list("/search/multi", mapOf("query" to query, "include_adult" to "false"))
            .results
            .mapNotNull { item ->
                when (item.mediaType) {
                    "movie" -> item.toCard(MediaType.MOVIE)
                    "tv" -> item.toCard(MediaType.TV)
                    else -> null
                }
            }
    }
}
