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

private fun todayIso(): String {
    val date = Instant.fromEpochMilliseconds(nowMillis()).toLocalDateTime(TimeZone.currentSystemDefault()).date
    return "${date.year}-${date.monthNumber.toString().padStart(2, '0')}-${date.dayOfMonth.toString().padStart(2, '0')}"
}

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

    suspend fun popular(type: MediaType): List<MediaCard> =
        list("/discover/${typePath(type)}", releasedParams(type)).results.mapNotNull { it.toCard(type) }

    suspend fun discover(type: MediaType, genre: Int): List<MediaCard> =
        list(
            "/discover/${typePath(type)}",
            releasedParams(type) + mapOf("with_genres" to genre.toString()),
        ).results.mapNotNull { it.toCard(type) }

    suspend fun genres(type: MediaType): List<Genre> =
        client.get(TMDB_BASE + "/genre/${typePath(type)}/list") {
            parameter("api_key", TMDB_KEY)
            parameter("language", "it-IT")
        }.body<TmdbGenres>().genres.map { Genre(it.id, it.name) }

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
