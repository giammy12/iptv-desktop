package it.costanzo.iptv.player

import androidx.compose.runtime.Composable

/** Permette al player nativo iOS di chiudere la schermata Compose quando l'utente esce. */
@Composable
expect fun HandleExternalPlayerClose(onClose: () -> Unit)
