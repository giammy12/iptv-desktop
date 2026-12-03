package app.iptv.desktop.player;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;

import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.dash.DashMediaSource;
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager;
import androidx.media3.exoplayer.drm.DrmSessionManager;
import androidx.media3.exoplayer.drm.FrameworkMediaDrm;
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.ui.PlayerView;

import android.util.Base64;

import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends AppCompatActivity {

    private ExoPlayer player;
    private PlayerView playerView;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean finished = false;
    private boolean isLive = false;
    private boolean liveSeekDone = false;
    private long pendingSeekMs = 0;
    private int retryCount = 0;
    private static final int MAX_RETRIES = 2;

    private final Runnable progressRunnable = new Runnable() {
        @Override
        public void run() {
            if (finished || player == null) return;
            sendProgress();
            handler.postDelayed(this, 5000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();
        setContentView(R.layout.activity_player);

        playerView = findViewById(R.id.player_view);
        TextView titleView = findViewById(R.id.player_title);

        String url = getIntent().getStringExtra("url");
        String title = getIntent().getStringExtra("title");
        isLive = Boolean.TRUE.equals(getIntent().getBooleanExtra("isLive", false));
        double startPosition = getIntent().getDoubleExtra("startPosition", 0);
        String userAgent = getIntent().getStringExtra("userAgent");
        String referer = getIntent().getStringExtra("referer");
        String manifestType = getIntent().getStringExtra("manifestType");

        if (title != null && !title.isEmpty()) {
            titleView.setText(title);
            titleView.setVisibility(View.VISIBLE);
        }

        Map<String, String> headers = new HashMap<>();
        String headersJson = getIntent().getStringExtra("headers");
        if (headersJson != null && !headersJson.isEmpty()) {
            try {
                JSONObject object = new JSONObject(headersJson);
                Iterator<String> keys = object.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    String value = object.optString(key, "");
                    if (!key.isEmpty() && !value.isEmpty()) headers.put(key, value);
                }
            } catch (Exception ignored) {
                // Header non validi: si prosegue senza.
            }
        }
        if (referer != null && !referer.isEmpty()) headers.put("Referer", referer);
        if (userAgent != null && !userAgent.isEmpty()) headers.put("User-Agent", userAgent);

        // Chiavi ClearKey (canali cifrati tipo Sky): keyId(hex) -> key(hex).
        Map<String, String> clearKeys = new HashMap<>();
        String clearKeysJson = getIntent().getStringExtra("clearKeys");
        if (clearKeysJson != null && !clearKeysJson.isEmpty()) {
            try {
                JSONObject object = new JSONObject(clearKeysJson);
                Iterator<String> it = object.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    String v = object.optString(k, "");
                    if (!k.isEmpty() && !v.isEmpty()) clearKeys.put(k, v);
                }
            } catch (Exception ignored) {
                // Chiavi non valide: si prosegue senza DRM.
            }
        }
        DrmSessionManager drmManager = null;
        if (!clearKeys.isEmpty()) {
            try {
                byte[] jwk = clearKeyJwk(clearKeys);
                drmManager = new DefaultDrmSessionManager.Builder()
                        .setUuidAndExoMediaDrmProvider(C.CLEARKEY_UUID, FrameworkMediaDrm.DEFAULT_PROVIDER)
                        .setMultiSession(true)
                        .build(new LocalMediaDrmCallback(jwk));
            } catch (Exception ignored) {
                drmManager = null;
            }
        }
        final DrmSessionManager drmFinal = drmManager;

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
                .setUserAgent(userAgent != null && !userAgent.isEmpty()
                        ? userAgent
                        : "Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36")
                .setDefaultRequestProperties(headers)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(20000)
                .setReadTimeoutMs(30000);

        player = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(httpFactory))
                .build();

        playerView.setPlayer(player);
        playerView.setUseController(true);
        playerView.setControllerAutoShow(true);
        playerView.setControllerShowTimeoutMs(4000);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS);
        playerView.setKeepScreenOn(true);
        playerView.requestFocus();

        if (url != null && !url.isEmpty()) {
            MediaItem item = MediaItem.fromUri(url);
            long startMs = (!isLive && startPosition > 0) ? (long) (startPosition * 1000) : C.TIME_UNSET;
            String lower = url.toLowerCase();
            String type = manifestType != null ? manifestType.toLowerCase() : "";
            // Sceglie la sorgente dal tipo dichiarato dalla playlist e, in mancanza,
            // dall'URL. I flussi mpegts/ts e senza estensione passano per il
            // factory di default (contiene l'extractor MPEG-TS).
            boolean isDash = type.equals("dash") || lower.contains(".mpd");
            boolean isHls = type.equals("hls") || lower.contains(".m3u8") || lower.contains("/playlist/") || lower.contains("/hls/");
            MediaSource mediaSource;
            if (isDash) {
                DashMediaSource.Factory factory = new DashMediaSource.Factory(httpFactory);
                if (drmFinal != null) factory.setDrmSessionManagerProvider(mi -> drmFinal);
                mediaSource = factory.createMediaSource(item);
            } else if (isHls) {
                HlsMediaSource.Factory factory = new HlsMediaSource.Factory(httpFactory)
                        .setAllowChunklessPreparation(true);
                if (drmFinal != null) factory.setDrmSessionManagerProvider(mi -> drmFinal);
                mediaSource = factory.createMediaSource(item);
            } else {
                DefaultMediaSourceFactory factory = new DefaultMediaSourceFactory(httpFactory);
                if (drmFinal != null) factory.setDrmSessionManagerProvider(mi -> drmFinal);
                mediaSource = factory.createMediaSource(item);
            }
            player.setMediaSource(mediaSource, startMs);
            player.setPlayWhenReady(true);
            player.prepare();
            if (!isLive && startMs > 0) {
                pendingSeekMs = startMs;
                player.seekTo(startMs);
            }
        }

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_READY) {
                    retryCount = 0;
                    // Per i live allineiamo al bordo diretta UNA sola volta: farlo a
                    // ogni STATE_READY generava un loop seek -> flush -> rebuffer.
                    if (isLive && !liveSeekDone) {
                        liveSeekDone = true;
                        player.seekToDefaultPosition();
                    } else if (!isLive && pendingSeekMs > 0) {
                        player.seekTo(pendingSeekMs);
                        pendingSeekMs = 0;
                    }
                }
                if (state == Player.STATE_ENDED) {
                    finishWithResult(true, null);
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                // Ritenta gli errori transitori (rete/sorgente) prima di arrendersi.
                if (retryCount < MAX_RETRIES && player != null && !finished) {
                    retryCount += 1;
                    handler.postDelayed(() -> {
                        if (player != null && !finished) {
                            player.prepare();
                            player.setPlayWhenReady(true);
                        }
                    }, 900);
                    return;
                }
                String code = error.getErrorCodeName();
                String message = error.getMessage();
                finishWithResult(false, (message != null && !message.isEmpty()) ? code + " · " + message : code);
            }
        });

        handler.postDelayed(progressRunnable, 5000);
    }

    private JSObject buildResult(boolean ended, String error) {
        JSObject result = new JSObject();
        long position = player != null ? Math.max(0, player.getCurrentPosition()) : 0;
        long duration = player != null ? player.getDuration() : 0;
        result.put("ok", true);
        result.put("position", position / 1000.0);
        result.put("duration", (duration == C.TIME_UNSET || duration < 0) ? 0 : duration / 1000.0);
        result.put("ended", ended);
        if (error != null && !error.isEmpty()) result.put("error", error);
        return result;
    }

    private void sendProgress() {
        if (PlayerBridge.listener != null) {
            PlayerBridge.listener.onProgress(buildResult(false, null));
        }
    }

    private void finishWithResult(boolean ended, String error) {
        if (finished) return;
        finished = true;
        handler.removeCallbacksAndMessages(null);
        JSObject result = buildResult(ended, error);
        if (PlayerBridge.listener != null) {
            PlayerBridge.listener.onFinished(result);
            PlayerBridge.listener = null;
        }
        finish();
    }

    @Override
    public void onBackPressed() {
        finishWithResult(false, null);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (player != null) player.setPlayWhenReady(false);
        sendProgress();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        if (player != null && !finished) player.setPlayWhenReady(true);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (!finished) {
            sendProgress();
            if (PlayerBridge.listener != null) {
                PlayerBridge.listener.onFinished(buildResult(false, null));
                PlayerBridge.listener = null;
            }
        }
        if (player != null) {
            player.release();
            player = null;
        }
        playerView.setPlayer(null);
        super.onDestroy();
    }

    private void hideSystemUi() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.hide(WindowInsetsCompat.Type.systemBars());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    /**
     * Costruisce una licenza ClearKey nel formato JWK Set che ExoPlayer
     * (LocalMediaDrmCallback) si aspetta: ogni coppia keyId/key in esadecimale
     * viene convertita in base64url senza padding.
     * { "keys":[{"kty":"oct","kid":"<b64url kid>","k":"<b64url key>"}], "type":"temporary" }
     */
    private static byte[] clearKeyJwk(Map<String, String> keys) {
        StringBuilder sb = new StringBuilder();
        sb.append("{\"keys\":[");
        boolean first = true;
        for (Map.Entry<String, String> entry : keys.entrySet()) {
            byte[] kid = hexToBytes(entry.getKey());
            byte[] key = hexToBytes(entry.getValue());
            if (kid == null || key == null) continue;
            if (!first) sb.append(",");
            first = false;
            sb.append("{\"kty\":\"oct\",\"kid\":\"").append(b64url(kid))
              .append("\",\"k\":\"").append(b64url(key)).append("\"}");
        }
        sb.append("],\"type\":\"temporary\"}");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static String b64url(byte[] bytes) {
        return Base64.encodeToString(bytes, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    private static byte[] hexToBytes(String value) {
        if (value == null) return null;
        String s = value.trim().toLowerCase();
        int len = s.length();
        if (len == 0 || len % 2 != 0) return null;
        byte[] out = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            int hi = Character.digit(s.charAt(i), 16);
            int lo = Character.digit(s.charAt(i + 1), 16);
            if (hi < 0 || lo < 0) return null;
            out[i / 2] = (byte) ((hi << 4) | lo);
        }
        return out;
    }
}
