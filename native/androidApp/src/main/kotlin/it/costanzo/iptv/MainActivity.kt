package it.costanzo.iptv

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val preferences = getSharedPreferences("costanzo", Context.MODE_PRIVATE)
        setContent {
            App(
                initialUrl = preferences.getString("playlist", null),
                onPlaylistLoaded = { url ->
                    preferences.edit().putString("playlist", url).apply()
                },
            )
        }
    }
}
