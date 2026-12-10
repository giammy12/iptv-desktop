package it.costanzo.iptv.epg

import java.io.ByteArrayInputStream
import java.util.zip.GZIPInputStream

actual fun gunzip(bytes: ByteArray): ByteArray =
    GZIPInputStream(ByteArrayInputStream(bytes)).use { it.readBytes() }
