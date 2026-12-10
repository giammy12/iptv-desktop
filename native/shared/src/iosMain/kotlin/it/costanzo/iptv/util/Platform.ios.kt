package it.costanzo.iptv.util

import platform.Foundation.NSDate

actual fun nowMillis(): Long = (NSDate().timeIntervalSince1970 * 1000).toLong()
