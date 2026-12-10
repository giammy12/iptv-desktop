package it.costanzo.iptv.epg

/** Cache locale della guida TV per mostrare subito i programmi al riavvio. */
expect suspend fun readEpgCache(): String?

expect suspend fun writeEpgCache(xml: String)
