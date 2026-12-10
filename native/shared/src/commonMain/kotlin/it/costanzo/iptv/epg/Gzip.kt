package it.costanzo.iptv.epg

fun isGzip(bytes: ByteArray): Boolean = bytes.size > 2 && bytes[0] == 0x1F.toByte() && bytes[1] == 0x8B.toByte()

fun gunzipIfNeeded(bytes: ByteArray): ByteArray = if (isGzip(bytes)) gunzip(bytes) else bytes

expect fun gunzip(bytes: ByteArray): ByteArray
