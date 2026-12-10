package it.costanzo.iptv.epg

import it.costanzo.iptv.model.Channel
import it.costanzo.iptv.model.Programme

private val PROGRAMME = Regex("""<programme\b([^>]*)>(.*?)</programme>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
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
    var count = 0
    for (block in PROGRAMME.findAll(content)) {
        val attributes = ATTRIBUTE.findAll(block.groupValues[1]).associate { it.groupValues[1].lowercase() to it.groupValues[2] }
        val channel = attributes["channel"] ?: continue
        val start = attributes["start"]?.let(::parseXmltvTime) ?: continue
        val stop = attributes["stop"]?.let(::parseXmltvTime) ?: (start + 3_600_000L)
        val title = TITLE.find(block.groupValues[2])?.groupValues?.get(1)?.let(::clean)?.takeIf { it.isNotBlank() } ?: continue
        val description = DESC.find(block.groupValues[2])?.groupValues?.get(1)?.let(::clean)?.takeIf { it.isNotBlank() }
        result.getOrPut(channel) { mutableListOf() }.add(Programme(channel, start, stop, title, description))
        count += 1
        if (count >= 400_000) break
    }
    return result.mapValues { (_, programmes) -> programmes.sortedBy(Programme::start) }
}

fun currentProgramme(programmes: List<Programme>?, now: Long): Programme? =
    programmes?.firstOrNull { it.start <= now && it.stop > now }

fun programmesFor(channel: Channel, epg: Map<String, List<Programme>>): List<Programme>? =
    epg[channel.tvgId] ?: epg[channel.name]
