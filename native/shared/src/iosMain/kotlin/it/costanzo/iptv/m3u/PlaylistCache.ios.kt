package it.costanzo.iptv.m3u

actual suspend fun readPlaylistCache(): String? = null

actual suspend fun writePlaylistCache(content: String) = Unit
