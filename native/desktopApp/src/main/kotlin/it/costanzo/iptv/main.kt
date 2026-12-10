package it.costanzo.iptv

import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import it.costanzo.iptv.di.initKoin

fun main() {
    initKoin()

    application {
        Window(
            onCloseRequest = ::exitApplication,
            title = "Costanzo IPTV",
        ) {
            App()
        }
    }
}
