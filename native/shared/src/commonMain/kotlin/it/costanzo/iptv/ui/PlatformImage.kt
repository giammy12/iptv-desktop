package it.costanzo.iptv.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale

/**
 * Immagine remota caricata con il decoder della piattaforma.
 *
 * Su iOS la decodifica avviene con UIImage/ImageIO: Skia non tocca piu' libpng/libjpeg,
 * che VLCKit porta con se' (conflitto di simboli che causava SIGBUS).
 */
@Composable
expect fun PlatformImage(
    model: String,
    contentDescription: String?,
    modifier: Modifier,
    contentScale: ContentScale,
    alpha: Float,
)
