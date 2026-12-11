package it.costanzo.iptv.epg

import it.costanzo.iptv.model.Channel
import it.costanzo.iptv.model.Programme
import it.costanzo.iptv.util.nowMillis

private val ATTRIBUTE = Regex("""([\w:-]+)\s*=\s*"([^"]*)"""")
private val TITLE = Regex("""<title[^>]*>(.*?)</title>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
private val DESC = Regex("""<desc[^>]*>(.*?)</desc>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))

private fun clean(value: String): String = value
    .replace(Regex("<[^>]+>"), " ")
    .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    .replace("&quot;", "\"").replace("&apos;", "'").replace("&#39;", "'")
    .replace(Regex("\\s+"), " ")
    .trim()

fun parseXmltvTime(value: String): Long? {
    val match = Regex("""^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?""").find(value.trim()) ?: return null
    val year = match.groupValues[1].toInt()
    val month = match.groupValues[2].toInt()
    val day = match.groupValues[3].toInt()
    val hour = match.groupValues[4].toInt()
    val minute = match.groupValues[5].toInt()
    val second = match.groupValues[6].toInt()
    val sign = if (match.groupValues[7] == "-") -1 else 1
    val offset = if (match.groupValues[7].isEmpty()) 0 else sign * (match.groupValues[8].toInt() * 3600 + match.groupValues[9].toInt() * 60)

    val adjustedYear = if (month <= 2) year - 1 else year
    val era = if (adjustedYear >= 0) adjustedYear / 400 else (adjustedYear - 399) / 400
    val yearOfEra = adjustedYear - era * 400
    val monthPrime = if (month > 2) month - 3 else month + 9
    val dayOfYear = (153 * monthPrime + 2) / 5 + day - 1
    val dayOfEra = yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear
    val days = era * 146097 + dayOfEra - 719468
    val seconds = days * 86400L + hour * 3600L + minute * 60L + second - offset
    return seconds * 1000L
}

fun parseXmltv(content: String): Map<String, List<Programme>> {
    val result = mutableMapOf<String, MutableList<Programme>>()
    val now = nowMillis()
    val windowStart = now - 6L * 60L * 60L * 1000L
    val windowEnd = now + 24L * 60L * 60L * 1000L
    var index = 0
    var count = 0
    while (count < 400_000) {
        val open = content.indexOf("<programme", index, ignoreCase = true)
        if (open < 0) break
        val tagEnd = content.indexOf('>', open)
        if (tagEnd < 0) break
        val close = content.indexOf("</programme>", tagEnd, ignoreCase = true)
        if (close < 0) break

        val attributes = ATTRIBUTE.findAll(content.substring(open + 10, tagEnd))
            .associate { it.groupValues[1].lowercase() to it.groupValues[2] }
        index = close + 12
        count += 1

        val channel = attributes["channel"] ?: continue
        val start = attributes["start"]?.let(::parseXmltvTime) ?: continue
        val stop = attributes["stop"]?.let(::parseXmltvTime) ?: (start + 3_600_000L)
        if (stop < windowStart || start > windowEnd) continue
        val body = content.substring(tagEnd + 1, close)
        val title = TITLE.find(body)?.groupValues?.get(1)?.let(::clean)?.takeIf { it.isNotBlank() } ?: continue
        val description = DESC.find(body)?.groupValues?.get(1)?.let(::clean)?.takeIf { it.isNotBlank() }
        result.getOrPut(channel) { mutableListOf() }.add(Programme(channel, start, stop, title, description))
    }
    return result.mapValues { (_, programmes) -> programmes.sortedBy(Programme::start) }
}

fun currentProgramme(programmes: List<Programme>?, now: Long): Programme? =
    programmes?.firstOrNull { it.start <= now && it.stop > now }

fun compactEpgKey(value: String?): String {
    if (value.isNullOrBlank()) return ""
    val base = value.replace(Regex("""(\.[a-z]{2,3}){1,3}$""", RegexOption.IGNORE_CASE), "")
    return base.lowercase().filter { it.isLetterOrDigit() }
}

fun looseEpgKey(value: String?): String =
    compactEpgKey(value).replace(Regex("(fhd|uhd|4k|hd|sd)"), "")

fun buildEpgIndex(epg: Map<String, List<Programme>>): Map<String, List<Programme>> = buildMap {
    epg.forEach { (key, list) ->
        put(key.lowercase(), list)
        put(compactEpgKey(key), list)
        put(looseEpgKey(key), list)
    }
}

fun programmesFor(channel: Channel, epg: Map<String, List<Programme>>): List<Programme>? =
    epg[channel.tvgId]
        ?: epg[compactEpgKey(channel.tvgId)]
        ?: epg[looseEpgKey(channel.tvgId)]
        ?: epg[channel.name]
        ?: epg[compactEpgKey(channel.name)]
        ?: epg[looseEpgKey(channel.name)]
