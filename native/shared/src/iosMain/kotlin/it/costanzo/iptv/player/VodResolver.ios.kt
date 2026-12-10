package it.costanzo.iptv.player

import it.costanzo.iptv.model.MediaType

actual suspend fun resolveVodStream(
    type: MediaType,
    tmdbId: Int,
    season: Int,
    episode: Int,
): VodStream? = null
