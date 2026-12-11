package it.costanzo.iptv

import android.content.Context
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import it.costanzo.iptv.util.AndroidPlatform

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AndroidPlatform.appContext = applicationContext
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        enableEdgeToEdge()
        val preferences = getSharedPreferences("costanzo", Context.MODE_PRIVATE)
        setContent {
            App(
                initialUrl = preferences.getString("playlist", null),
                initialFavorites = preferences.getStringSet("favorites", emptySet())?.toSet() ?: emptySet(),
                initialProgress = preferences.getString("progress", null),
                onPlaylistLoaded = { url ->
                    preferences.edit().putString("playlist", url).apply()
                },
                onFavoritesChanged = { favorites ->
                    preferences.edit().putStringSet("favorites", favorites).apply()
                },
                onProgressChanged = { progress ->
                    preferences.edit().putString("progress", progress).apply()
                },
            )
        }
    }
}
