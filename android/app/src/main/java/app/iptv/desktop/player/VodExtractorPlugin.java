package app.iptv.desktop.player;

import android.annotation.SuppressLint;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Collections;

/**
 * Estrae il manifest HLS di vixsrc usando una WebView (Chromium).
 *
 * Lo stack HTTP nativo di Android viene bloccato da Cloudflare con un 403
 * (fingerprint TLS non-browser); la WebView è un vero Chromium e passa.
 *
 * Strategia: carichiamo una pagina di vixsrc.to (per entrare nell'origine),
 * poi da dentro quella pagina eseguiamo un fetch() SAME-ORIGIN di /api -> /embed.
 * Essendo same-origin non c'è CORS, e usando Chromium si supera Cloudflare.
 * Restituiamo l'HTML dell'embed (contiene window.masterPlaylist) al lato JS,
 * che poi lo analizza. La WebView non si vede e viene distrutta subito: la
 * riproduzione avviene sul player nativo ExoPlayer.
 */
@CapacitorPlugin(name = "VodExtractor")
public class VodExtractorPlugin extends Plugin {

    private static final String TAG = "VodExtractor";
    private static final String DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
    private static final long TIMEOUT_MS = 25000;
    private static final long POLL_MS = 500;
    private static final long INJECT_DELAY_MS = 400;

    @SuppressLint({"SetJavaScriptEnabled", "StaticFieldLeak"})
    @PluginMethod
    public void extract(final PluginCall call) {
        final String pageUrl = call.getString("pageUrl");
        final String apiUrl = call.getString("apiUrl");
        if (pageUrl == null || pageUrl.isEmpty() || apiUrl == null || apiUrl.isEmpty()) {
            call.reject("parametri mancanti");
            return;
        }

        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                try {
                    final WebView web = new WebView(getContext());
                    WebSettings s = web.getSettings();
                    s.setJavaScriptEnabled(true);
                    s.setDomStorageEnabled(true);
                    s.setUserAgentString(DESKTOP_UA);
                    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
                    s.setLoadsImagesAutomatically(false);
                    s.setBlockNetworkImage(true);
                    s.setCacheMode(WebSettings.LOAD_NO_CACHE);

                    final Handler handler = new Handler(Looper.getMainLooper());
                    final boolean[] done = { false };
                    final boolean[] injected = { false };
                    final long[] started = { System.currentTimeMillis() };

                    final Runnable cleanup = new Runnable() {
                        @Override
                        public void run() {
                            try {
                                web.stopLoading();
                                web.loadUrl("about:blank");
                                web.destroy();
                            } catch (Exception ignored) {
                            }
                        }
                    };

                    final String injectJs =
                            "window.__vod='';(async function(){try{" +
                            "var a=await fetch('" + apiUrl.replace("'", "\\'") + "',{headers:{'Accept':'application/json, text/plain, */*'},credentials:'include'});" +
                            "if(!a.ok){window.__vod='ERR:api '+a.status;return;}" +
                            "var j=await a.json();" +
                            "if(!j||!j.src){window.__vod='ERR:nosrc';return;}" +
                            "var eu=new URL(j.src,location.origin).href;" +
                            "var e=await fetch(eu,{headers:{'Accept':'text/html,application/xhtml+xml'},credentials:'include'});" +
                            "if(!e.ok){window.__vod='ERR:embed '+e.status;return;}" +
                            "var h=await e.text();window.__vod='OK:'+h;" +
                            "}catch(x){window.__vod='ERR:'+(x&&x.message?x.message:x);}})();";

                    final Runnable[] poll = new Runnable[1];
                    poll[0] = new Runnable() {
                        @Override
                        public void run() {
                            if (done[0]) return;
                            if (System.currentTimeMillis() - started[0] > TIMEOUT_MS) {
                                done[0] = true;
                                cleanup.run();
                                resolveError(call, "Nessun manifest dal provider (timeout)");
                                return;
                            }
                            web.evaluateJavascript("(window.__vod||'')", new android.webkit.ValueCallback<String>() {
                                @Override
                                public void onReceiveValue(String value) {
                                    if (done[0]) return;
                                    String v = unquote(value);
                                    if (v != null && v.startsWith("OK:")) {
                                        done[0] = true;
                                        cleanup.run();
                                        JSObject res = new JSObject();
                                        res.put("ok", true);
                                        res.put("html", v.substring(3));
                                        call.resolve(res);
                                    } else if (v != null && v.startsWith("ERR:")) {
                                        done[0] = true;
                                        cleanup.run();
                                        resolveError(call, "Provider: " + v.substring(4));
                                    } else {
                                        handler.postDelayed(poll[0], POLL_MS);
                                    }
                                }
                            });
                        }
                    };

                    web.setWebViewClient(new WebViewClient() {
                        @Override
                        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                            return false;
                        }

                        @Override
                        public void onPageFinished(WebView view, String url) {
                            if (injected[0] || done[0]) return;
                            if (url == null || url.startsWith("about:")) return;
                            injected[0] = true;
                            handler.postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    if (done[0]) return;
                                    web.evaluateJavascript(injectJs, null);
                                    handler.postDelayed(poll[0], POLL_MS);
                                }
                            }, INJECT_DELAY_MS);
                        }
                    });

                    web.loadUrl(pageUrl, Collections.singletonMap("Referer", "https://vixsrc.to/"));
                } catch (Exception e) {
                    Log.w(TAG, "extract failed", e);
                    resolveError(call, e.getMessage() != null ? e.getMessage() : "estrazione non riuscita");
                }
            }
        });
    }

    private void resolveError(PluginCall call, String message) {
        JSObject res = new JSObject();
        res.put("ok", false);
        res.put("error", message);
        call.resolve(res);
    }

    /** evaluateJavascript restituisce il risultato come stringa JSON ("..."). */
    private static String unquote(String v) {
        if (v == null || v.equals("null")) return "";
        if (v.length() >= 2 && v.charAt(0) == '"' && v.charAt(v.length() - 1) == '"') {
            String inner = v.substring(1, v.length() - 1);
            return inner
                    .replace("\\\"", "\"")
                    .replace("\\\\", "\\")
                    .replace("\\/", "/")
                    .replace("\\n", "\n")
                    .replace("\\r", "\r")
                    .replace("\\t", "\t")
                    .replace("\\u003C", "<")
                    .replace("\\u003E", ">")
                    .replace("\\u0026", "&");
        }
        return v;
    }
}
