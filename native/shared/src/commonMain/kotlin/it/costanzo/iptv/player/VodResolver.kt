package it.costanzo.iptv.player

import it.costanzo.iptv.model.MediaType

data class VodStream(
    val url: String,
    val referrer: String? = null,
    val cookie: String? = null,
)

/**
 * Risolve lo stream HLS di un film o episodio partendo dall'id TMDB.
 * Su Android usa una WebView nascosta per superare Cloudflare; sugli altri
 * target verrà implementato con lo stack nativo dedicato.
 */
expect suspend fun resolveVodStream(
    type: MediaType,
    tmdbId: Int,
    season: Int = 1,
    episode: Int = 1,
): VodStream?
