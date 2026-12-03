package app.iptv.desktop.player;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativePlayer")
public class PlayerPlugin extends Plugin {

    private PluginCall pendingCall;

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url mancante");
            return;
        }
        String title = call.getString("title", "");
        boolean isLive = Boolean.TRUE.equals(call.getBoolean("isLive", false));
        double startPosition = call.getDouble("startPosition", 0.0);
        String userAgent = call.getString("userAgent", "");
        String referer = call.getString("referer", "");
        String manifestType = call.getString("manifestType", "");
        JSObject headers = call.getObject("headers");
        JSObject clearKeys = call.getObject("clearKeys");

        if (pendingCall != null) {
            pendingCall.reject("player gia' aperto");
            pendingCall = null;
        }
        pendingCall = call;

        PlayerBridge.listener = new PlayerBridge.Listener() {
            @Override
            public void onFinished(JSObject result) {
                notifyListeners("finished", result);
                PluginCall active = pendingCall;
                pendingCall = null;
                if (active != null) active.resolve(result);
                PlayerBridge.listener = null;
            }

            @Override
            public void onProgress(JSObject result) {
                notifyListeners("progress", result);
            }
        };

        try {
            Intent intent = new Intent(getContext(), PlayerActivity.class);
            intent.putExtra("url", url);
            intent.putExtra("title", title);
            intent.putExtra("isLive", isLive);
            intent.putExtra("startPosition", startPosition);
            intent.putExtra("userAgent", userAgent);
            intent.putExtra("referer", referer);
            intent.putExtra("manifestType", manifestType);
            if (headers != null) {
                intent.putExtra("headers", headers.toString());
            }
            if (clearKeys != null) {
                intent.putExtra("clearKeys", clearKeys.toString());
            }
            if (getActivity() == null) {
                pendingCall = null;
                call.reject("activity non disponibile");
                return;
            }
            getActivity().startActivity(intent);
        } catch (Exception error) {
            pendingCall = null;
            call.reject(error.getMessage());
        }
    }
}
