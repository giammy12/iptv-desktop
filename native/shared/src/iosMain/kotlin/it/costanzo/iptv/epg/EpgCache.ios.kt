package it.costanzo.iptv.epg

actual suspend fun readEpgCache(): String? = null

actual suspend fun writeEpgCache(xml: String) = Unit
