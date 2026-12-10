package it.costanzo.iptv.util

import android.os.Handler
import android.os.Looper
import fi.iki.elonen.NanoHTTPD
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.Collections

private var server: NanoHTTPD? = null
private const val PAIRING_PORT = 8787

actual fun startListPairingServer(onList: (String) -> Unit): String? {
    stopListPairingServer()
    return try {
        val http = PairingServer(PAIRING_PORT, onList)
        http.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
        server = http
        "http://${localIpv4()}:$PAIRING_PORT"
    } catch (failure: Throwable) {
        server = null
        null
    }
}

actual fun stopListPairingServer() {
    runCatching {
        server?.stop()
    }
    server = null
}

private class PairingServer(port: Int, private val onList: (String) -> Unit) : NanoHTTPD(port) {
    override fun serve(session: IHTTPSession): Response {
        return when {
            session.method == Method.POST && session.uri == "/save" -> {
                val body = HashMap<String, String>()
                runCatching { session.parseBody(body) }
                val url = (session.parameters["url"]?.firstOrNull()
                    ?: body["postData"]?.substringAfter("url=", "")?.substringBefore("&"))
                    ?.trim()
                    ?.replace("%3A", ":")
                    ?.replace("%2F", "/")
                    ?.replace("+", " ")
                    .orEmpty()
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    Handler(Looper.getMainLooper()).post { onList(url) }
                    page("Lista ricevuta. La TV sta caricando i canali.", true)
                } else {
                    page("Link non valido: deve iniziare con http:// o https://", false)
                }
            }
            else -> page("", false)
        }
    }

    private fun page(message: String, ok: Boolean): Response {
        val note = if (message.isBlank()) "" else
            """<div class="note ${if (ok) "ok" else "err"}">$message</div>"""
        val html = """
            <!doctype html>
            <html lang="it">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width,initial-scale=1">
              <title>Costanzo IPTV</title>
              <style>
                :root { color-scheme: dark; }
                * { box-sizing: border-box; }
                body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
                  background: radial-gradient(circle at 50% 0%, #2a0a0d, #050507 60%);
                  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color:#f5f5f7; }
                .card { width:100%; max-width:440px; margin:24px; padding:28px 24px; border-radius:22px;
                  background:rgba(15,15,18,.92); border:1px solid #2a2a30; box-shadow:0 30px 80px rgba(0,0,0,.55); }
                .brand { display:flex; align-items:center; gap:12px; margin-bottom:6px; }
                .dot { width:38px; height:38px; border-radius:12px; border:3px solid #e50914;
                  display:flex; align-items:center; justify-content:center; }
                .dot span { width:0; height:0; border-left:11px solid #fff; border-top:7px solid transparent; border-bottom:7px solid transparent; margin-left:3px; }
                h1 { font-size:21px; margin:0; letter-spacing:.5px; }
                p { color:#a0a0aa; font-size:13px; line-height:1.5; }
                input { width:100%; padding:14px; border-radius:12px; border:1px solid #34343c;
                  background:#0b0b0e; color:#fff; font-size:15px; outline:none; }
                input:focus { border-color:#e50914; }
                button { width:100%; margin-top:12px; padding:14px; border:0; border-radius:12px;
                  background:#e50914; color:#fff; font-size:16px; font-weight:700; }
                .note { margin-top:14px; padding:12px; border-radius:12px; font-size:13px; }
                .note.ok { background:#14301f; color:#8ff0b5; }
                .note.err { background:#341416; color:#ff9aa2; }
              </style>
            </head>
            <body>
              <main class="card">
                <div class="brand"><div class="dot"><span></span></div><h1>Costanzo IPTV</h1></div>
                <p>Incolla qui il link della lista M3U. La TV lo riceve e carica subito i canali.</p>
                <form method="post" action="/save">
                  <input name="url" type="url" inputmode="url" placeholder="https://.../lista.m3u" required>
                  <button type="submit">Invia alla TV</button>
                </form>
                $note
              </main>
            </body>
            </html>
        """.trimIndent()
        return newFixedLengthResponse(Response.Status.OK, "text/html; charset=utf-8", html)
    }
}

private fun localIpv4(): String {
    return runCatching {
        Collections.list(NetworkInterface.getNetworkInterfaces())
            .asSequence()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { Collections.list(it.inetAddresses).asSequence() }
            .filterIsInstance<Inet4Address>()
            .firstOrNull { !it.isLoopbackAddress }
            ?.hostAddress
    }.getOrNull() ?: "127.0.0.1"
}
