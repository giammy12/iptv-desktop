package app.iptv.desktop.player;

import com.getcapacitor.JSObject;

/**
 * Ponte tra l'attivita' del player nativo e il plugin Capacitor.
 */
public final class PlayerBridge {
    public interface Listener {
        void onFinished(JSObject result);
        void onProgress(JSObject result);
    }

    public static volatile Listener listener;

    private PlayerBridge() {
    }
}
