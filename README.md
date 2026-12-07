# IPTV Desktop

App desktop per Windows e Linux che riproduce liste IPTV in formato **M3U/M3U8**, con **Shaka Player** per HLS, MPEG-DASH e ClearKey, ricerca, preferiti e guida **EPG XMLTV**. Include inoltre una sezione **on demand** con catalogo **TMDB** per film e serie TV.

## Funzioni

- Import di playlist da URL HTTP/HTTPS o da file locale `.m3u` / `.m3u8`.
- Aggiornamento automatico delle playlist remote: controllo all’avvio, ogni ora e al ritorno in primo piano; download quando la lista ha più di 24 ore, con retry dopo un’ora in caso di errore.
- Lettura di `tvg-id`, `tvg-name`, `tvg-logo`, `group-title` e opzioni VLC `http-user-agent` / `http-referrer`.
- Supporto a header personalizzati tramite `#EXTVLCOPT`, `#EXTHTTP`, `#KODIPROP inputstream.adaptive.stream_headers` / `manifest_headers` e parametri dopo `|` nell’URL. Gli header `inputstream.adaptive` hanno precedenza sugli altri formati.
- Tipo di player dichiarato dalla lista tramite `#KODIPROP manifest_type` / `file_type` per ogni canale.
- Supporto alle chiavi ClearKey estratte direttamente da `#KODIPROP license_type=clearkey` e `license_key`, incluse più coppie `keyId:key` e oggetti JSON con più chiavi.
- Player Shaka per HLS, MPEG-DASH e canali DASH/HLS con ClearKey, più `mpegts.js` per i flussi MPEG-TS continui.
- Play/pausa, volume, schermo intero, canale precedente/successivo, qualità e tracce audio.
- **Interfaccia rinnovata**: tema “Aurora”, barra di navigazione a pillole, rail canali laterale, stato di avanzamento del programma e card con progresso EPG.
- **Fullscreen cinematografico**: barra dei controlli e info canale che scompaiono dopo 3 secondi e ricompaiono al movimento del mouse, con cursore nascosto; scorciatoie `Spazio`, `←`/`→`, `↑`/`↓`, `M`, `P`, `F`, `R`.
- Riconoscimento automatico di flussi HLS/DASH anche per URL senza estensione, seguendo i redirect e il `Content-Type` della risposta.
- Estrazione automatica del flusso quando il canale punta a una pagina web.
- Visualizzazione della pagina incorporata se non viene trovato un flusso diretto.
- Ricerca per nome canale, gruppo o `tvg-id`.
- Preferiti persistenti.
- Import EPG da URL o file XMLTV e visualizzazione dei programmi in onda e successivi.
- Salvataggio locale dei dati nella cartella dati dell'applicazione.
- Riproduzione tramite lo stack di rete Chromium di Electron, con header e CORS gestiti a livello di sessione.
- **Sezione Film e Serie TV** con catalogo, poster, trame, cast, trailer e ricerca tramite **TMDB**.
- **Riproduzione on demand** tramite provider esterno: l’URL viene costruito con il `tmdb_id` (`vixsrc.to/movie/{id}` e `vixsrc.to/tv/{id}/{stagione}/{episodio}`).
- **Ricerca intelligente**: trova titoli per nome, genere o *argomento*. “zombie”, “terremoti”, “viaggio nel tempo” o “pandemia” restituiscono film e serie attinenti anche se la parola non è nel titolo (keyword TMDB, con dizionario italiano→inglese dei concetti).
- **Navigazione per genere**: sezione “Sfoglia per genere” su desktop e TV con griglia dedicata e caricamento progressivo di altri titoli.
- **Ripresa della visione automatica**: la posizione viene salvata ogni 10 secondi e a ogni pausa/seek, senza pulsanti manuali; alla riapertura il player riparte dal punto salvato.
- **Player on demand completo**: velocità di riproduzione, qualità, audio, sottotitoli, picture-in-picture, schermo intero e countdown con annullamento per il passaggio automatico all’episodio successivo.
- **Continua a guardare** con minutaggio, avanzamento, episodio corrente e passaggio all’episodio successivo al termine.
- **Preferiti on demand** per film e serie, legati all’utente.
- **Account locali** con registrazione e accesso: playlist, canali, EPG, preferiti, progressi e preferiti film/serie sono separati per ogni utente.
- **Due aree separate**: IPTV (dirette) e On demand, con sidebar dedicata.
- **Player IPTV**: sottotitoli da HLS/DASH e da `#EXTVLCOPT:sub-file`, picture-in-picture, schermo intero con controlli che si nascondono e ricompaiono al mouse, play/pausa con la barra spaziatrice, ricarica rapida del flusso e badge della risoluzione.

> Usa esclusivamente playlist, flussi e contenuti che hai il diritto di utilizzare. L'app non include contenuti, abbonamenti o liste IPTV. Il catalogo TMDB e il provider di riproduzione sono servizi di terze parti.

## Requisiti

- Node.js 22 o successivo (la versione consigliata è in `.nvmrc`)
- npm 10 o successivo

## Avvio in sviluppo

Con nvm:

```bash
nvm use
npm ci
npm run dev
```

In alternativa, con una versione di Node.js 22 o successiva già installata:

```bash
npm install
npm run dev
```

Vite avvia l'interfaccia su `http://127.0.0.1:5173`; Electron si apre automaticamente.

## Aggiornamento automatico playlist

Le playlist importate da URL vengono riscaricate e riparsate automaticamente quando sono più vecchie di 24 ore. Il controllo avviene 5 secondi dopo l’accesso, ogni ora, quando la finestra torna in primo piano e quando torna la connessione. In caso di errore viene ritentato dopo un’ora.

Le playlist importate da file locale non vengono aggiornate automaticamente. Se l’app è chiusa non esegue download in background: il refresh parte alla successiva apertura.

## Debug del traffico HTTP con HTTP Toolkit

Avvia HTTP Toolkit, controlla la porta del proxy nella pagina **Intercept** (normalmente `8000`) e avvia l'app con:

```bash
IPTV_DEV_PROXY=http://127.0.0.1:8000 npm run dev
```

Tutto il traffico HTTP/HTTPS dell'app (renderer, Shaka e processo principale) viene inviato al proxy di HTTP Toolkit. In questa modalità l'app ignora gli errori di certificato, necessari per il MITM locale: usala solo con un proxy fidato e non in produzione.

## Verifica e build

```bash
npm test          # test dei parser e degli helper, una tantum
npm run test:watch
npm run typecheck
npm run build
```

Test end-to-end opzionale (avvia Vite ed Electron e riproduce un segmento HLS di prova):

```bash
npm run smoke
```

Il test richiede accesso a `test-streams.mux.dev`. Se il segmento è già stato scaricato, puoi indicarne il percorso con la variabile d'ambiente `IPTV_SMOKE_SEGMENT`. Imposta `IPTV_SMOKE_MPEGTS=1` per includere il test MPEG-TS e `IPTV_SMOKE_DASH_URL` con un manifest `.mpd` per il test DASH; con `IPTV_SMOKE_CLEARKEY=<keyId>:<key>` viene aggiunta la decifratura ClearKey al test DASH. Se Vite è già in esecuzione sulla porta 5173, usa `IPTV_SMOKE_PORT=5174`; per testare un eseguibile già impacchettato usa `IPTV_SMOKE_PACKAGED=/percorso/eseguibile`.

Build dell'installer Windows:

```bash
npm run dist:win
```

Build dei pacchetti Linux AppImage e `.deb`:

```bash
npm run dist:linux
```

I file generati si trovano nella cartella `release/`. La build Linux va eseguita direttamente su Linux: da Windows la creazione dei symlink richiesti dall'AppImage può fallire per permessi del filesystem.

Su Linux, se `electron-builder` segnala dipendenze mancanti, installa le librerie di sistema richieste da Electron (ad esempio `libnss3`, `libatk-bridge2.0-0`, `libgtk-3-0` e `libasound2`, a seconda della distribuzione).

## Come funziona l’EPG

I programmi XMLTV vengono associati ai canali tramite l’attributo `tvg-id` della playlist. Se `tvg-id` non è presente, l’app prova il nome del canale. Affinché la guida funzioni, gli identificativi devono coincidere.

Esempio:

```m3u
#EXTINF:-1 tvg-id="rai1.it" group-title="Generali",Rai 1
https://esempio.it/rai1.m3u8
```

```xml
<programme channel="rai1.it" start="20260101120000 +0200" stop="20260101130000 +0200">
  <title lang="it">Programma</title>
</programme>
```

## Account e database locale

Al primo avvio l’app chiede di creare un account o di accedere. Tutti i dati dell’utente sono salvati in un database **SQLite locale** dentro la cartella dati dell’app:

- Windows: `%APPDATA%\iptv-desktop-player\iptv-desktop.db`
- Linux: `~/.config/iptv-desktop-player/iptv-desktop.db`

Il database contiene utenti (password con hash scrypt), playlist, canali, guide EPG, preferiti, progressi di visione e preferiti film/serie. Gli account sono **locali al dispositivo**: per sincronizzare Windows e Android TV servirà in futuro un backend remoto.

Al primo accesso, se trovi dati delle versioni precedenti (`iptv-desktop-data.json` e `iptv-desktop-progress.json`), vengono importati automaticamente nell’account e i file originali vengono rinominati con estensione `.imported`.

Per il backup è sufficiente copiare `iptv-desktop.db` (a app chiusa).

## Film e serie (TMDB)

La sezione **On demand** usa l’API v3 di TMDB per catalogo, ricerca, dettagli, stagioni ed episodi, e costruisce l’URL di riproduzione verso il provider `vixsrc.to`.

Configurazione della chiave API:

1. Apri **Impostazioni → Catalogo film e serie**.
2. Incolla una chiave API TMDB v3 (gratuita su `themoviedb.org/settings/api`).
3. Salva: la chiave viene scritta in `iptv-desktop-settings.json` nella cartella dati dell’app.

La chiave può anche essere fornita con la variabile d’ambiente `TMDB_API_KEY` (ha precedenza). Se non viene configurata nulla, viene usata la chiave predefinita del progetto.

Note:

- L’interfaccia non contatta direttamente TMDB: le richieste passano dal processo principale di Electron, che aggiunge la chiave e applica una cache di 30 minuti.
- Il player on demand è **nativo**: l’app risolve il manifest HLS del provider e lo riproduce con `hls.js` nel nostro `<video>`, con controlli nostri (play/pausa, seek, volume, qualità, audio, sottotitoli, picture-in-picture, schermo intero). Non usa l’interfaccia del provider.
- La posizione viene salvata automaticamente nel database dell’utente (ogni 5 secondi, su pausa/seek/fine e all’uscita).
- Il provider è esterno e può essere geo-limitato, temporaneamente offline o cambiare dominio; in quel caso il video non parte anche se il catalogo TMDB è disponibile.
- Non vengono né scaricati né archiviati i filmati: l’app apre solo lo stream indicato dal provider.

## Android TV

L'app Android TV usa **Capacitor** per l'interfaccia e **Media3 ExoPlayer nativo** per la riproduzione (HLS, DASH, MPEG-TS, header HTTP, decodifica hardware). Il video non passa dal WebView: si evitano i problemi di flusso “solo audio” tipici di Fire TV.

Requisiti: JDK 21 (JBR di Android Studio), Android SDK con platform 35+, `local.properties` con `sdk.dir`.

```bash
npm run android:sync
cd android
./gradlew assembleDebug        # Windows: gradlew.bat assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`.

Installazione su Fire TV / Android TV:

```bash
adb connect <IP-del-dispositivo>:5555
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

La UI ha una modalità TV (classi CSS `.tv`, navigazione spaziale con D-pad, focus visibile, testi e aree più grandi). Il telecomando usa le frecce per muovere il focus, OK per selezionare, Back per tornare indietro. Il motore di navigazione scorre automaticamente pagina, righe e griglie per tenere l’elemento a fuoco sempre in vista, include la sezione “Sfoglia per genere” e la ricerca intelligente (titolo, genere e argomento) con tastiera a schermo.

## iOS

L'app iOS è generata con Capacitor; la riproduzione HLS usa il player nativo di iOS (`<video>` con manifest HLS), quindi funziona anche senza MSE. La build richiede macOS/Xcode: il workflow `.github/workflows/ios.yml` compila un **IPA non firmato** su GitHub Actions e lo pubblica come release.

```bash
npm run ios:sync
```

Per installare l'IPA non firmato servono AltStore o Sideloadly con il proprio Apple ID; per una distribuzione diretta serve un certificato Apple Developer e un profilo di provisioning.

## Scorciatoie

| Combinazione | Azione |
| --- | --- |
| `/` | Focus sulla ricerca |
| `Alt` + `←` / `→` | Canale precedente / successivo |
| `Spazio` | Play / pausa |
| `Esc` | Chiudi guida o finestra |

## Note tecniche

- I flussi HTTP/HTTPS vengono caricati direttamente da Chromium, con header personalizzati applicati dal processo principale di Electron.
- Il `Referer` automatico del renderer (ad esempio `http://127.0.0.1:5173/`) viene rimosso: ai flussi viene inviato solo il `Referer` dichiarato nella playlist.
- Gli header del canale (`User-Agent`, `Host`, `Cookie`, `Referer` e header personalizzati) vengono propagati anche agli host raggiunti tramite redirect HTTP.
- Le risorse remote vengono recuperate solo quando aggiungi o aggiorni una sorgente.
- In produzione il renderer viene servito da `http://127.0.0.1` su una porta casuale con token nel percorso: serve a inviare un `Referer` HTTP valido al player on demand, che rifiuta le origini opache (`app://`, `file://`).
- Lo User-Agent predefinito dell'app è quello di Chrome su Windows 10; per i flussi IPTV restano validi gli header dichiarati nella playlist.
- Per il player on demand gli header `Referer` e i client hints del browser vengono conservati; per gli altri flussi restano le regole di pulizia descritte sopra.
- Non sono presenti analisi, pubblicità o servizi di tracciamento.
- I file XMLTV compressi `.gz` non sono supportati in questa versione.
- Le pagine web che non espongono un flusso diretto vengono mostrate nella finestra incorporata del player.
- Un canale non può essere riprodotto se il suo URL è scaduto, il dominio non esiste più, il server applica blocchi geografici o rifiuta la richiesta. Questi casi dipendono dalla sorgente, non dal player.
- Un canale potrebbe non funzionare per limiti geografici, scadenza del token, protezioni del server o incompatibilità del codec.

## Struttura

```text
main.cjs                    Processo principale Electron, rete, IPC, sicurezza e client TMDB
backend.cjs                 Account e database SQLite locale (utenti e dati separati)
preload.cjs                 API sicura esposta al renderer
src/components/             Interfaccia React (IPTV live)
src/components/vod/         Catalogo on demand: griglia, dettagli, player
src/lib/m3u.ts              Parser delle playlist
src/lib/epg.ts              Parser e utility XMLTV
src/lib/storage.ts          Dati locali e helper dei flussi
src/lib/tmdb.ts             Client TMDB tipizzato e helper immagini
src/lib/vixsrc.ts           Costruzione URL del provider e parsing eventi
src/lib/progress.ts         Chiavi, ripresa e “continua a guardare”
tests/                      Test di parser, progressi e provider
scripts/generate-icons.mjs  Generazione delle icone dell'app
```
