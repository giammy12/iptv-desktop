package it.costanzo.iptv.epg

import it.costanzo.iptv.util.AndroidPlatform
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

private fun cacheFile(): File = File(AndroidPlatform.appContext.filesDir, "epg-cache.xml")

actual suspend fun readEpgCache(): String? = withContext(Dispatchers.IO) {
    runCatching {
        val file = cacheFile()
        if (file.exists() && file.length() > 1024) file.readText() else null
    }.getOrNull()
}

actual suspend fun writeEpgCache(xml: String) {
    withContext(Dispatchers.IO) {
        runCatching {
            val file = cacheFile()
            val temp = File(file.parentFile, "${file.name}.tmp")
            temp.writeText(xml)
            if (file.exists()) file.delete()
            temp.renameTo(file)
        }
    }
}
