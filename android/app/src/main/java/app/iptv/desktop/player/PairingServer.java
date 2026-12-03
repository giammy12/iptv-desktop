package app.iptv.desktop.player;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import fi.iki.elonen.NanoHTTPD;

/**
 * Mini server HTTP locale (solo LAN) che serve una pagina al telefono per incollare il link
 * della playlist M3U. Al submit, inoltra il link all'app tramite il plugin Capacitor.
 */
public class PairingServer extends NanoHTTPD {

    private final PairingPlugin plugin;

    public PairingServer(int port, PairingPlugin plugin) {
        super(port);
        this.plugin = plugin;
    }

    @Override
    public Response serve(IHTTPSession session) {
        String uri = session.getUri() == null ? "/" : session.getUri();
        Method method = session.getMethod();

        if (Method.POST.equals(method) && uri.startsWith("/submit")) {
            try {
                session.parseBody(new HashMap<String, String>());
            } catch (Exception ignored) {
                // corpo non leggibile: si prova comunque con i parametri
            }
            Map<String, List<String>> params = session.getParameters();
            String url = first(params, "url");
            String name = first(params, "name");
            if (url != null && !url.trim().isEmpty()) {
                plugin.emitSubmit(url.trim(), name == null ? "" : name.trim());
                return html(Response.Status.OK, successPage());
            }
            return html(Response.Status.BAD_REQUEST, formPage("Inserisci un link valido."));
        }

        return html(Response.Status.OK, formPage(null));
    }

    private Response html(Response.Status status, String body) {
        Response response = newFixedLengthResponse(status, "text/html; charset=utf-8", body);
        response.addHeader("Cache-Control", "no-store");
        return response;
    }

    private String first(Map<String, List<String>> params, String key) {
        List<String> list = params.get(key);
        return (list != null && !list.isEmpty()) ? list.get(0) : null;
    }

    private String page(String inner) {
        return "<!doctype html><html lang=\"it\"><head>"
            + "<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
            + "<title>Aggiungi playlist</title>"
            + "<style>"
            + "*{box-sizing:border-box;font-family:-apple-system,Segoe UI,Roboto,sans-serif}"
            + "body{margin:0;background:#0a0a0e;color:#f5f6f8;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}"
            + ".card{width:100%;max-width:440px;background:#15151c;border-radius:18px;padding:26px;box-shadow:0 20px 60px rgba(0,0,0,.5)}"
            + "h1{font-size:20px;margin:0 0 4px}p{color:#9aa0ab;font-size:14px;margin:0 0 18px;line-height:1.5}"
            + "label{display:block;font-size:13px;color:#c3c9d9;margin:14px 0 6px}"
            + "input{width:100%;padding:14px;border-radius:10px;border:1px solid #2a2a35;background:#0e0e14;color:#fff;font-size:16px}"
            + "button{width:100%;margin-top:20px;padding:15px;border:0;border-radius:10px;background:#e50914;color:#fff;font-size:16px;font-weight:700}"
            + ".ok{text-align:center}.ok .tick{font-size:48px}"
            + "</style></head><body><div class=\"card\">" + inner + "</div></body></html>";
    }

    private String formPage(String error) {
        String err = error == null ? "" : "<p style=\"color:#ff6b6b\">" + escape(error) + "</p>";
        return page(
            "<h1>Aggiungi una playlist</h1>"
            + "<p>Incolla qui il link M3U della tua lista: verra' aggiunto alla TV.</p>"
            + err
            + "<form method=\"POST\" action=\"/submit\">"
            + "<label>Link M3U</label>"
            + "<input name=\"url\" type=\"url\" inputmode=\"url\" autocomplete=\"off\" placeholder=\"http://...\" required>"
            + "<label>Nome (facoltativo)</label>"
            + "<input name=\"name\" type=\"text\" autocomplete=\"off\" placeholder=\"La mia lista\">"
            + "<button type=\"submit\">Invia alla TV</button>"
            + "</form>"
        );
    }

    private String successPage() {
        return page(
            "<div class=\"ok\"><div class=\"tick\">&#10003;</div>"
            + "<h1>Inviato!</h1>"
            + "<p>La playlist e' stata inviata alla TV. Puoi chiudere questa pagina.</p></div>"
        );
    }

    private String escape(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
