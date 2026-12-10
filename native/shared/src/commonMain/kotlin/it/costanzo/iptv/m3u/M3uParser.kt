package it.costanzo.iptv.m3u

import it.costanzo.iptv.model.Channel

private val ATTRIBUTE = Regex("""([\w-]+)=(?:"([^"]*)"|'([^']*)'|([^\s]+))""")

private fun attributes(line: String): Map<String, String> =
    ATTRIBUTE.findAll(line).associate { match ->
        match.groupValues[1].lowercase() to (match.groupValues[2].ifEmpty { match.groupValues[3].ifEmpty { match.groupValues[4] } })
    }

private fun firstCommaOutsideQuotes(value: String): Int {
    var quoted = false
    var quote = ' '
    value.forEachIndexed { index, character ->
        if ((character == '"' || character == '\'') && (index == 0 || value[index - 1] != '\\')) {
            if (quoted && character == quote) quoted = false else if (!quoted) { quoted = true; quote = character }
        } else if (character == ',' && !quoted) return index
    }
    return -1
}

private fun resolve(base: String?, value: String): String {
    val url = value.trim()
    if (url.startsWith("http://") || url.startsWith("https://")) return url
    if (base == null) return url
    return base.substringBeforeLast('/') + "/" + url.trimStart('/')
}

private fun optionHeaders(options: Map<String, String>): Map<String, String> {
    val headers = mutableMapOf<String, String>()
    fun put(name: String, value: String) {
        val key = when (name.trim().lowercase()) {
            "user-agent" -> "User-Agent"
            "referer", "referrer" -> "Referer"
            else -> name.trim()
        }
        headers[key] = value
    }
    fun add(value: String?) {
        value?.split('|', '&')?.forEach { part ->
            val index = part.indexOf('=')
            if (index > 0) put(part.substring(0, index), part.substring(index + 1).trim())
        }
    }
    options["http-user-agent"]?.let { put("User-Agent", it) }
    (options["http-referrer"] ?: options["http-referer"])?.let { put("Referer", it) }
    add(options["kodi.inputstream.adaptive.stream_headers"])
    add(options["kodi.inputstream.adaptive.manifest_headers"])
    return headers
}

fun parseM3u(content: String, baseUrl: String? = null): List<Channel> {
    val text = content.removePrefix("\uFEFF")
    if (!text.contains("#EXTINF", ignoreCase = true)) throw IllegalArgumentException("Il file non è una lista M3U")
    if (Regex("#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE|ENDLIST)", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
        throw IllegalArgumentException("È una playlist HLS, non una lista di canali")
    }

    val channels = mutableListOf<Channel>()
    var name = ""
    var info = emptyMap<String, String>()
    var options = mutableMapOf<String, String>()
    var group = ""

    fun emit(rawUrl: String) {
        if (rawUrl.isBlank()) return
        val headers = optionHeaders(options)
        val display = name.ifBlank { info["tvg-name"].orEmpty() }.ifBlank { "Canale" }
        channels += Channel(
            id = "${rawUrl.hashCode()}-${display.hashCode()}",
            name = display,
            url = resolve(baseUrl, rawUrl),
            group = info["group-title"]?.ifBlank { null } ?: group.ifBlank { "Senza gruppo" },
            logo = info["tvg-logo"],
            tvgId = info["tvg-id"],
            userAgent = headers["User-Agent"],
            referrer = headers["Referer"],
            licenseType = options["kodi.inputstream.adaptive.license_type"],
            licenseKey = options["kodi.inputstream.adaptive.license_key"],
        )
    }

    for (rawLine in text.split('\n')) {
        val line = rawLine.trim()
        when {
            line.startsWith("#EXTINF:", ignoreCase = true) -> {
                val separator = firstCommaOutsideQuotes(line)
                info = attributes(line)
                name = if (separator >= 0) line.substring(separator + 1).trim() else ""
            }
            line.startsWith("#EXTGRP:", ignoreCase = true) -> group = line.substringAfter(':').trim()
            line.startsWith("#EXTVLCOPT:", ignoreCase = true) -> {
                val option = line.substringAfter(':')
                val index = option.indexOf('=')
                if (index > 0) options[option.substring(0, index).trim().lowercase()] = option.substring(index + 1).trim()
            }
            line.startsWith("#KODIPROP:", ignoreCase = true) -> {
                val option = line.substringAfter(':')
                val index = option.indexOf('=')
                if (index > 0) options["kodi." + option.substring(0, index).trim().lowercase()] = option.substring(index + 1).trim()
            }
            line.isNotEmpty() && !line.startsWith("#") -> {
                emit(line)
                name = ""
                info = emptyMap()
                options = mutableMapOf()
                group = ""
            }
        }
    }
    if (channels.isEmpty()) throw IllegalArgumentException("Nessun canale trovato")
    return channels
}

fun parseM3uEpgUrl(content: String): String? = parseM3uEpgUrls(content).firstOrNull()

fun parseM3uEpgUrls(content: String): List<String> {
    val first = content.removePrefix("\uFEFF").lineSequence().firstOrNull() ?: return emptyList()
    if (!first.startsWith("#EXTM3U", ignoreCase = true)) return emptyList()
    val match = Regex("""(?:x-tvg-url|url-tvg)\s*=\s*(?:"([^"]+)"|'([^']+)')""", RegexOption.IGNORE_CASE).find(first) ?: return emptyList()
    return (match.groupValues[1].ifEmpty { match.groupValues[2] })
        .split(',')
        .map { it.trim() }
        .filter { it.startsWith("http") }
}
