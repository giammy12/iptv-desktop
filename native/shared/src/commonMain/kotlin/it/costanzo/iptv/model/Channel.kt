package it.costanzo.iptv.model

data class Channel(
    val id: String,
    val name: String,
    val url: String,
    val group: String,
    val logo: String? = null,
    val tvgId: String? = null,
    val userAgent: String? = null,
    val referrer: String? = null,
    val licenseType: String? = null,
    val licenseKey: String? = null,
    val forceHls: Boolean = false,
    val cookie: String? = null,
)
