package it.costanzo.iptv.util

import kotlinx.datetime.Clock

fun nowMillis(): Long = Clock.System.now().toEpochMilliseconds()
