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
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.ui.PlayerView;

import com.getcapacitor.JSObject;

import org.json.JSONObject;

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
    private long pendingSeekMs = 0;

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
            MediaSource mediaSource;
            if (lower.contains(".m3u8") || lower.contains("/playlist/")) {
                mediaSource = new HlsMediaSource.Factory(httpFactory).createMediaSource(item);
            } else {
                mediaSource = new DefaultMediaSourceFactory(httpFactory).createMediaSource(item);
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
                    if (isLive) {
                        player.seekToDefaultPosition();
                    } else if (pendingSeekMs > 0) {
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
                finishWithResult(false, error.getMessage());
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
}
