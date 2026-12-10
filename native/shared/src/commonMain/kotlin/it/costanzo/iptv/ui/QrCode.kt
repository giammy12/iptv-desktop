package it.costanzo.iptv.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

@Composable
expect fun QrCode(content: String, modifier: Modifier = Modifier)
