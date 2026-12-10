package it.costanzo.iptv.model

enum class MediaType { MOVIE, TV }

data class MediaCard(
    val id: Int,
    val mediaType: MediaType,
    val title: String,
    val year: String? = null,
    val rating: Double? = null,
    val poster: String? = null,
    val backdrop: String? = null,
    val overview: String? = null,
)
