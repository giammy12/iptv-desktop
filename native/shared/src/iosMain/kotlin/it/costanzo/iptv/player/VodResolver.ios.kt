@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package it.costanzo.iptv.player

import it.costanzo.iptv.model.MediaType
import kotlinx.coroutines.suspendCancellableCoroutine
import platform.CoreGraphics.CGRectMake
import platform.Foundation.NSObject
import platform.Foundation.NSURL
import platform.Foundation.NSURLRequest
import platform.WebKit.WKWebView
import platform.WebKit.WKWebViewConfiguration
import platform.WebKit.WKWebsiteDataStore
import platform.WebKit.WKNavigation
import platform.WebKit.WKNavigationDelegateProtocol
import platform.darwin.DISPATCH_TIME_NOW
import platform.darwin.dispatch_after
import platform.darwin.dispatch_async
import platform.darwin.dispatch_get_main_queue
import platform.darwin.dispatch_time
import kotlin.coroutines.resume

private const val VIXSRC_IOS = "https://vixsrc.to"
private const val DESKTOP_UA_IOS =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"

actual suspend fun resolveVodStream(
    type: MediaType,
    tmdbId: Int,
    season: Int,
    episode: Int,
): VodStream? = suspendCancellableCoroutine { continuation ->
    val pagePath = if (type == MediaType.TV) "/tv/$tmdbId/$season/$episode" else "/movie/$tmdbId"
    val apiPath = if (type == MediaType.TV) "/api/tv/$tmdbId/$season/$episode" else "/api/movie/$tmdbId"
    val pageUrl = "$VIXSRC_IOS$pagePath?lang=it"
    val apiUrl = "$VIXSRC_IOS$apiPath?lang=it"

    dispatch_async(dispatch_get_main_queue()) {
        val configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = WKWebsiteDataStore.defaultDataStore()
        val web = WKWebView(frame = CGRectMake(0.0, 0.0, 1.0, 1.0), configuration = configuration)
        web.customUserAgent = DESKTOP_UA_IOS

        var finished = false
        var injected = false
        var attempts = 0

        fun finish(stream: VodStream?) {
            if (finished) return
            finished = true
            runCatching {
                web.stopLoading()
                web.loadHTMLString("", null)
            }
            if (continuation.isActive) continuation.resume(stream)
        }

        fun schedulePoll() {
            dispatch_after(
                dispatch_time(DISPATCH_TIME_NOW, 450_000_000L),
                dispatch_get_main_queue(),
            ) { poll() }
        }

        fun inject() {
            if (finished) return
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
            web.evaluateJavaScript(script, null)
            schedulePoll()
        }

        fun poll() {
            if (finished) return
            web.evaluateJavaScript("(window.__vod||'')") { result, _ ->
                val value = (result as? String).orEmpty()
                when {
                    value.startsWith("OK:") -> finish(parseIosMasterPlaylist(value.substring(3)))
                    value.startsWith("ERR:") -> {
                        if (value.contains("403") && attempts < 3) {
                            attempts += 1
                            web.evaluateJavaScript("window.__vod=''", null)
                            dispatch_after(
                                dispatch_time(DISPATCH_TIME_NOW, 1_500_000_000L),
                                dispatch_get_main_queue(),
                            ) { inject() }
                        } else {
                            finish(null)
                        }
                    }
                    else -> schedulePoll()
                }
            }
        }

        val delegate = object : NSObject(), WKNavigationDelegateProtocol {
            override fun webView(webView: WKWebView, didFinishNavigation: WKNavigation?) {
                if (injected || finished) return
                injected = true
                dispatch_after(
                    dispatch_time(DISPATCH_TIME_NOW, 1_200_000_000L),
                    dispatch_get_main_queue(),
                ) { inject() }
            }
        }
        web.navigationDelegate = delegate

        // Mantiene vivi webview e delegate fino alla fine.
        val keepAlive = listOf(web, delegate)
        dispatch_after(
            dispatch_time(DISPATCH_TIME_NOW, 30_000_000_000L),
            dispatch_get_main_queue(),
        ) {
            if (!finished) finish(null)
            keepAlive.size
        }

        val request = NSURL.URLWithString(pageUrl)?.let { NSURLRequest.requestWithURL(it) }
        if (request != null) web.loadRequest(request) else finish(null)
    }
}

private fun parseIosMasterPlaylist(html: String): VodStream? {
    val start = html.indexOf("masterPlaylist")
    val block = if (start >= 0) html.substring(start, minOf(html.length, start + 6000)) else html
    fun pick(name: String): String? =
        Regex("""["']?$name["']?\s*:\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
            .find(block)?.groupValues?.getOrNull(1)

    val token = pick("token")
    val expires = pick("expires")
    val asn = pick("asn")
    var playlist = Regex("""\burl\s*:\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
        .find(block)?.groupValues?.getOrNull(1)
    if (playlist.isNullOrBlank()) {
        playlist = Regex("""https?://[^"'\s]+\.m3u8[^"'\s]*""", RegexOption.IGNORE_CASE).find(html)?.value
    }
    if (playlist.isNullOrBlank()) return null

    val absolute = if (playlist.startsWith("http")) playlist else "$VIXSRC_IOS/${playlist.removePrefix("/")}"
    val extra = buildList {
        token?.takeIf { it.isNotBlank() }?.let { add("token=$it") }
        expires?.takeIf { it.isNotBlank() }?.let { add("expires=$it") }
        asn?.takeIf { it.isNotBlank() }?.let { add("asn=$it") }
        if (!absolute.contains("cf=")) add("cf=1")
    }
    if (extra.isEmpty()) return VodStream(absolute, "$VIXSRC_IOS/")
    val separator = if ('?' in absolute) '&' else '?'
    return VodStream(absolute + separator + extra.joinToString("&"), "$VIXSRC_IOS/")
}
