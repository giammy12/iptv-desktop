package it.costanzo.iptv.epg

/** Su iOS l'EPG è disattivato per evitare picchi di memoria all'avvio. */
expect fun supportsEpg(): Boolean
