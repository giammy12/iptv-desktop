package app.iptv.desktop.player;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativePlayer")
public class PlayerPlugin extends Plugin {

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
        JSObject headers = call.getObject("headers");

        PlayerBridge.listener = new PlayerBridge.Listener() {
            @Override
            public void onFinished(JSObject result) {
                notifyListeners("finished", result);
                PlayerBridge.listener = null;
            }

            @Override
            public void onProgress(JSObject result) {
                notifyListeners("progress", result);
            }
        };

        Intent intent = new Intent(getContext(), PlayerActivity.class);
        intent.putExtra("url", url);
        intent.putExtra("title", title);
        intent.putExtra("isLive", isLive);
        intent.putExtra("startPosition", startPosition);
        intent.putExtra("userAgent", userAgent);
        intent.putExtra("referer", referer);
        if (headers != null) {
            intent.putExtra("headers", headers.toString());
        }
        if (getActivity() != null) {
            getActivity().startActivity(intent);
        }
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }
}
