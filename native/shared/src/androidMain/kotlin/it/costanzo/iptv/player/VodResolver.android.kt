package it.costanzo.iptv.player

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.util.Log
import it.costanzo.iptv.model.MediaType
import it.costanzo.iptv.util.AndroidPlatform
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Collections
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume

private const val VIXSRC = "https://vixsrc.to"
private const val DESKTOP_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
private const val TIMEOUT_MS = 40_000L
private const val POLL_MS = 500L
private const val INJECT_DELAY_MS = 1_500L

actual suspend fun resolveVodStream(
    type: MediaType,
    tmdbId: Int,
    season: Int,
    episode: Int,
): VodStream? = suspendCancellableCoroutine { continuation ->
    val extractor = VodExtractor(
        context = AndroidPlatform.appContext,
        type = type,
        tmdbId = tmdbId,
        season = season,
        episode = episode,
    ) { stream -> if (continuation.isActive) continuation.resume(stream) }
    continuation.invokeOnCancellation { extractor.cancel() }
    extractor.start()
}

private class VodExtractor(
    private val context: Context,
    private val type: MediaType,
    private val tmdbId: Int,
    private val season: Int,
    private val episode: Int,
    private val onDone: (VodStream?) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private val finished = AtomicBoolean(false)
    private var web: WebView? = null
    private var injected = false
    private var attempts = 0

    private val pagePath = if (type == MediaType.TV) "/tv/$tmdbId/$season/$episode" else "/movie/$tmdbId"
    private val apiPath = if (type == MediaType.TV) "/api/tv/$tmdbId/$season/$episode" else "/api/movie/$tmdbId"

    fun start() = handler.post { create() }

    fun cancel() = handler.post { finish(null, notify = false) }

    @SuppressLint("SetJavaScriptEnabled")
    private fun create() {
        try {
            val view = WebView(context)
            web = view
            with(view.settings) {
                javaScriptEnabled = true
                domStorageEnabled = true
                userAgentString = DESKTOP_UA
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                loadsImagesAutomatically = false
                blockNetworkImage = true
                cacheMode = WebSettings.LOAD_NO_CACHE
            }
            view.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = false

                override fun onPageFinished(view: WebView, url: String?) {
                    if (injected || finished.get()) return
                    if (url.isNullOrBlank() || url.startsWith("about:")) return
                    injected = true
                    Log.d("VodResolver", "onPageFinished: $url")
                    handler.postDelayed({ inject() }, INJECT_DELAY_MS)
                }
            }
            view.loadUrl("$VIXSRC$pagePath?lang=it", Collections.singletonMap("Referer", "$VIXSRC/"))
            handler.postDelayed({ if (!finished.get()) finish(null) }, TIMEOUT_MS)
        } catch (_: Throwable) {
            finish(null)
        }
    }

    private fun inject() {
        val view = web ?: return
        if (finished.get()) return
        val apiUrl = "$VIXSRC$apiPath?lang=it"
        val script = """
            window.__vod='';(async function(){try{
            var a=await fetch('$apiUrl',{headers:{'Accept':'application/json, text/plain, */*'},credentials:'include'});
            if(!a.ok){window.__vod='ERR:api '+a.status;return;}
            var j=await a.json();
            if(!j||!j.src){window.__vod='ERR:nosrc';return;}
            var eu=new URL(j.src,location.origin).href;
            var e=await fetch(eu,{headers:{'Accept':'text/html,application/xhtml+xml'},credentials:'include'});
            if(!e.ok){window.__vod='ERR:embed '+e.status;return;}
            var h=await e.text();window.__vod='OK:'+h;
            }catch(x){window.__vod='ERR:'+(x&&x.message?x.message:x);}})();
        """.trimIndent()
        view.evaluateJavascript(script, null)
        handler.postDelayed({ poll() }, POLL_MS)
    }

    private fun poll() {
        if (finished.get()) return
        val view = web ?: return
        view.evaluateJavascript("(window.__vod||'')") { raw ->
            if (finished.get()) return@evaluateJavascript
            val value = unquote(raw)
            if (value.isNotEmpty()) Log.d("VodResolver", "poll: ${value.take(120)}")
            when {
                value.startsWith("OK:") -> finish(parseMasterPlaylist(value.substring(3)))
                value.startsWith("ERR:") -> {
                    if (value.contains("403") && attempts < 3) {
                        attempts += 1
                        Log.d("VodResolver", "retry $attempts dopo $value")
                        view.evaluateJavascript("window.__vod=''", null)
                        handler.postDelayed({ inject() }, 1_500)
                    } else {
                        finish(null)
                    }
                }
                else -> handler.postDelayed({ poll() }, POLL_MS)
            }
        }
    }

    private fun finish(result: VodStream?, notify: Boolean = true) {
        if (!finished.compareAndSet(false, true)) return
        val view = web
        web = null
        runCatching {
            view?.stopLoading()
            view?.loadUrl("about:blank")
            view?.destroy()
        }
        if (notify) onDone(result)
    }
}

/** evaluateJavascript restituisce una stringa JSON: la decodifica. */
private fun unquote(value: String?): String {
    if (value.isNullOrEmpty() || value == "null") return ""
    if (value.length >= 2 && value.first() == '"' && value.last() == '"') {
        return value.substring(1, value.length - 1)
            .replace("\\\"", "\"")
            .replace("\\\\", "\\")
            .replace("\\/", "/")
            .replace("\\n", "\n")
            .replace("\\r", "\r")
            .replace("\\t", "\t")
            .replace("\\u003C", "<")
            .replace("\\u003E", ">")
            .replace("\\u0026", "&")
    }
    return value
}

private fun parseMasterPlaylist(html: String): VodStream? {
    val start = html.indexOf("masterPlaylist")
    val block = if (start >= 0) html.substring(start, minOf(html.length, start + 6000)) else html
    val token = pick(block, "token")
    val expires = pick(block, "expires")
    val asn = pick(block, "asn")
    var playlist = Regex("""\burl\s*:\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
        .find(block)?.groupValues?.getOrNull(1)
    if (playlist.isNullOrBlank()) {
        playlist = Regex("""https?://[^"'\s]+\.m3u8[^"'\s]*""", RegexOption.IGNORE_CASE).find(html)?.value
    }
    if (playlist.isNullOrBlank()) return null

    val absolute = if (playlist.startsWith("http")) playlist else "$VIXSRC/${playlist.removePrefix("/")}"
    val cookie = runCatching {
        android.webkit.CookieManager.getInstance().getCookie(VIXSRC)
    }.getOrNull()
    val extra = buildList {
        token?.takeIf { it.isNotBlank() }?.let { add("token=$it") }
        expires?.takeIf { it.isNotBlank() }?.let { add("expires=$it") }
        asn?.takeIf { it.isNotBlank() }?.let { add("asn=$it") }
        if (!absolute.contains("cf=")) add("cf=1")
    }
    if (extra.isEmpty()) return VodStream(absolute, "$VIXSRC/", cookie)
    val separator = if ('?' in absolute) '&' else '?'
    return VodStream(absolute + separator + extra.joinToString("&"), "$VIXSRC/", cookie)
}

private fun pick(block: String, name: String): String? =
    Regex("""["']?$name["']?\s*:\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
        .find(block)?.groupValues?.getOrNull(1)
