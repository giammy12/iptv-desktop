package app.iptv.desktop.player;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Enumeration;

import fi.iki.elonen.NanoHTTPD;

/**
 * Plugin Capacitor "Pairing": avvia un server HTTP locale per ricevere dal telefono il link
 * di una playlist M3U (comodo per non digitare URL lunghi col telecomando) e lo inoltra all'app.
 */
@CapacitorPlugin(name = "Pairing")
public class PairingPlugin extends Plugin {

    private PairingServer server;

    @PluginMethod
    public void start(PluginCall call) {
        int port = call.getInt("port", 8787);
        try {
            if (server != null) {
                server.stop();
                server = null;
            }
            server = new PairingServer(port, this);
            server.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false);
            String ip = localIp();
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("ip", ip);
            result.put("port", port);
            result.put("url", "http://" + ip + ":" + port + "/");
            call.resolve(result);
        } catch (Exception error) {
            if (server != null) {
                server.stop();
                server = null;
            }
            call.reject("Server locale non avviato: " + error.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (server != null) {
            server.stop();
            server = null;
        }
        call.resolve();
    }

    void emitSubmit(String url, String name) {
        JSObject data = new JSObject();
        data.put("url", url);
        data.put("name", name);
        notifyListeners("submit", data);
    }

    @Override
    protected void handleOnDestroy() {
        if (server != null) {
            server.stop();
            server = null;
        }
    }

    /** Trova un IPv4 di LAN (funziona sia con Wi-Fi che con Ethernet della TV). */
    private String localIp() {
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces.hasMoreElements()) {
                NetworkInterface intf = interfaces.nextElement();
                if (!intf.isUp() || intf.isLoopback()) continue;
                Enumeration<InetAddress> addresses = intf.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress address = addresses.nextElement();
                    if (address instanceof Inet4Address && !address.isLoopbackAddress() && address.isSiteLocalAddress()) {
                        return address.getHostAddress();
                    }
                }
            }
        } catch (Exception ignored) {
            // nessuna interfaccia utile
        }
        return "127.0.0.1";
    }
}
