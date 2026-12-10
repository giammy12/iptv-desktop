package it.costanzo.iptv.m3u

/** Cache locale della lista canali per aprire l'app senza attendere la rete. */
expect suspend fun readPlaylistCache(): String?

expect suspend fun writePlaylistCache(content: String)
