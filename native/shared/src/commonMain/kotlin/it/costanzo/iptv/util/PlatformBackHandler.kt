package it.costanzo.iptv.util

import androidx.compose.runtime.Composable

/** Gestisce il tasto Indietro del telecomando/telefono quando disponibile. */
@Composable
expect fun PlatformBackHandler(enabled: Boolean = true, onBack: () -> Unit)
