package it.costanzo.iptv.m3u

import it.costanzo.iptv.util.AndroidPlatform
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

private fun cacheFile(): File = File(AndroidPlatform.appContext.filesDir, "playlist-cache.m3u")

actual suspend fun readPlaylistCache(): String? = withContext(Dispatchers.IO) {
    runCatching {
        val file = cacheFile()
        if (file.exists() && file.length() > 1024) file.readText() else null
    }.getOrNull()
}

actual suspend fun writePlaylistCache(content: String) {
    withContext(Dispatchers.IO) {
        runCatching {
            val file = cacheFile()
            val temp = File(file.parentFile, "${file.name}.tmp")
            temp.writeText(content)
            if (file.exists()) file.delete()
            temp.renameTo(file)
        }
    }
}
