package it.costanzo.iptv

import androidx.compose.ui.window.ComposeUIViewController
import platform.Foundation.NSUserDefaults

fun MainViewController() = ComposeUIViewController {
    val defaults = NSUserDefaults.standardUserDefaults
    val favorites = defaults.stringForKey("favorites")
        ?.split("\n")
        ?.filter { it.isNotBlank() }
        ?.toSet()
        ?: emptySet()

    App(
        initialUrl = defaults.stringForKey("playlist"),
        initialFavorites = favorites,
        initialProgress = defaults.stringForKey("progress"),
        onPlaylistLoaded = { url -> defaults.setObject(url, forKey = "playlist") },
        onFavoritesChanged = { values -> defaults.setObject(values.joinToString("\n"), forKey = "favorites") },
        onProgressChanged = { progress -> defaults.setObject(progress, forKey = "progress") },
    )
}
