package it.costanzo.iptv.model

data class Programme(
    val channel: String,
    val start: Long,
    val stop: Long,
    val title: String,
    val description: String? = null,
)
