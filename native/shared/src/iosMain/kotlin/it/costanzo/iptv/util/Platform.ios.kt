@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package it.costanzo.iptv.util

import platform.posix.time

actual fun nowMillis(): Long = time(null) * 1000L
