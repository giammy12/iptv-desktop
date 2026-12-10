package it.costanzo.iptv.util

/**
 * Avvia una piccola pagina web sulla rete locale per ricevere la lista M3U
 * dal telefono tramite QR. Restituisce l'indirizzo da mostrare nel QR.
 */
expect fun startListPairingServer(onList: (String) -> Unit): String?

expect fun stopListPairingServer()
