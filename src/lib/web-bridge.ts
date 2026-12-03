/**
 * Bridge "web" di sviluppo/anteprima: implementa la stessa API di `window.iptv` usando
 * `fetch` diretto (TMDB) e `localStorage`. Serve per provare l'interfaccia Android TV e la
 * navigazione col telecomando in un normale browser, senza Electron né Capacitor.
 *
 * La riproduzione reale dei flussi (vixsrc/HLS) resta appannaggio del player nativo su TV:
 * in questo bridge `vodResolve` prova comunque, ma dal browser di solito fallisce per CORS.
 */
import type {
  AppData,
  AppSettings,
  DesktopApi,
  MediaFavorite,
  ProgressMap,
  SettingsInfo,
  User,
  VodResolveResult,
} from '../types'

const DEFAULT_TMDB_API_KEY = '01f45505f878c38cde9fed9c396f9e9a'
const SESSION_KEY = 'iptv.web.session'
const SETTINGS_KEY = 'iptv.web.settings'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // quota piena o storage non disponibile: si ignora.
  }
}

function currentUserId(): string | null {
  return localStorage.getItem(SESSION_KEY)
}

const emptyData: AppData = {
  version: 2,
  playlists: [],
  channels: [],
  favorites: [],
  epgSources: [],
  activeEpgId: null,
}

/**
 * Canali demo per l'anteprima web (stream HLS pubblici con CORS abilitato): servono solo
 * a provare la sezione Dirette e la riproduzione nel browser. Sul dispositivo nativo i
 * canali arrivano dalle playlist M3U dell'utente, non da qui.
 */
const DEMO_CHANNELS = [
  { name: 'Demo One', group: 'Intrattenimento', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { name: 'Apple BipBop', group: 'Intrattenimento', url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8' },
  { name: 'Tears of Steel', group: 'Film', url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8' },
  { name: 'Sintel', group: 'Film', url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8' },
  { name: 'Big Buck Bunny', group: 'Film', url: 'https://test-streams.mux.dev/pts_shift/master.m3u8' },
  { name: 'Live Sport 1', group: 'Sport', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { name: 'Live Sport 2', group: 'Sport', url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8' },
  { name: 'News 24', group: 'News', url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8' },
]

function demoData(): AppData {
  return {
    ...emptyData,
    playlists: [{ id: 'demo', name: 'Canali demo', type: 'url', channelCount: DEMO_CHANNELS.length, lastUpdated: new Date().toISOString() }],
    channels: DEMO_CHANNELS.map((channel, index) => ({
      id: `demo-${index}`,
      playlistId: 'demo',
      name: channel.name,
      url: channel.url,
      group: channel.group,
      position: index,
    })),
  }
}

export function installWebBridge(): void {
  if (window.iptv) return

  const tmdbCache = new Map<string, unknown>()

  const api: DesktopApi = {
    platform: 'desktop',

    async authRegister(input) {
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '')
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: 'invalid_email' }
      if (password.length < 8) return { ok: false, error: 'weak_password' }
      const users = read<Record<string, { user: User; password: string }>>('iptv.web.users', {})
      if (users[email]) return { ok: false, error: 'email_in_use' }
      const user: User = {
        id: crypto.randomUUID(),
        email,
        name: String(input.name || '').trim().slice(0, 80),
        createdAt: new Date().toISOString(),
      }
      users[email] = { user, password }
      write('iptv.web.users', users)
      localStorage.setItem(SESSION_KEY, user.id)
      write(`iptv.web.sessionUser.${user.id}`, user)
      return { ok: true, user }
    },

    async authLogin(input) {
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '')
      const users = read<Record<string, { user: User; password: string }>>('iptv.web.users', {})
      const entry = users[email]
      if (!entry || entry.password !== password) return { ok: false, error: 'invalid_credentials' }
      localStorage.setItem(SESSION_KEY, entry.user.id)
      write(`iptv.web.sessionUser.${entry.user.id}`, entry.user)
      return { ok: true, user: entry.user }
    },

    async authRestore() {
      const id = currentUserId()
      if (!id) return { ok: true, user: null }
      const user = read<User | null>(`iptv.web.sessionUser.${id}`, null)
      return { ok: true, user }
    },

    async authLogout() {
      localStorage.removeItem(SESSION_KEY)
      return { ok: true }
    },

    async loadData() {
      const id = currentUserId()
      if (!id) return { ok: false, error: 'unauthorized' }
      const stored = read<AppData>(`iptv.web.data.${id}`, { ...emptyData })
      // Prima esecuzione senza canali: popola con i canali demo per l'anteprima.
      if (!stored.channels || stored.channels.length === 0) return { ok: true, data: demoData() }
      return { ok: true, data: stored }
    },

    async saveData(data) {
      const id = currentUserId()
      if (!id) return { ok: false, error: 'unauthorized' }
      write(`iptv.web.data.${id}`, data)
      return { ok: true }
    },

    async loadProgress() {
      const id = currentUserId()
      if (!id) return { ok: false, error: 'unauthorized' }
      return { ok: true, progress: read<ProgressMap>(`iptv.web.progress.${id}`, {}) }
    },

    async saveProgress(progress) {
      const id = currentUserId()
      if (!id) return { ok: false, error: 'unauthorized' }
      write(`iptv.web.progress.${id}`, progress)
      return { ok: true }
    },

    async loadMediaFavorites() {
      const id = currentUserId()
      if (!id) return { ok: false, error: 'unauthorized' }
      return { ok: true, items: read<MediaFavorite[]>(`iptv.web.favorites.${id}`, []) }
    },

    async saveMediaFavorites(items) {
      const id = currentUserId()
      if (!id) return { ok: false, error: 'unauthorized' }
      write(`iptv.web.favorites.${id}`, items)
      return { ok: true }
    },

    async getSettings(): Promise<SettingsInfo> {
      const stored = read<AppSettings>(SETTINGS_KEY, {})
      return {
        tmdbApiKey: stored.tmdbApiKey || '',
        tmdbConfigured: true,
        tmdbKeySource: stored.tmdbApiKey ? 'settings' : 'default',
      }
    },

    async saveSettings(settings) {
      const stored = read<AppSettings>(SETTINGS_KEY, {})
      if (settings.tmdbApiKey !== undefined) stored.tmdbApiKey = settings.tmdbApiKey.trim()
      write(SETTINGS_KEY, stored)
      return api.getSettings()
    },

    async tmdbRequest(endpoint, params) {
      if (!/^\/[a-z0-9/_-]+$/i.test(endpoint)) return { ok: false, error: 'Endpoint TMDB non valido' }
      const stored = read<AppSettings>(SETTINGS_KEY, {})
      const key = stored.tmdbApiKey || DEFAULT_TMDB_API_KEY
      const query = new URLSearchParams({ api_key: key, language: 'it-IT' })
      for (const [name, value] of Object.entries(params || {})) {
        if (value === undefined || value === null || value === '') continue
        query.set(name, String(value))
      }
      const url = `https://api.themoviedb.org/3${endpoint}?${query.toString()}`
      if (tmdbCache.has(url)) return { ok: true, data: tmdbCache.get(url) }
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' } })
        if (response.status === 401) return { ok: false, error: 'Chiave API TMDB non valida', status: 401 }
        if (!response.ok) return { ok: false, error: `TMDB ha risposto con stato ${response.status}`, status: response.status }
        const data = await response.json()
        tmdbCache.set(url, data)
        return { ok: true, data }
      } catch (error) {
        return { ok: false, error: `Connessione a TMDB non riuscita: ${error instanceof Error ? error.message : 'rete'}` }
      }
    },

    async vodResolve(input): Promise<VodResolveResult> {
      // Dal browser non è possibile per via dei CORS: la risoluzione reale avviene su TV.
      void input
      return { ok: false, error: 'La riproduzione è disponibile solo sull’app TV (player nativo).' }
    },

    async fetchText(url) {
      try {
        const response = await fetch(url)
        if (!response.ok) return { ok: false, error: `HTTP ${response.status}` }
        return { ok: true, content: await response.text() }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Download non riuscito' }
      }
    },

    async probeStream() {
      return { format: 'unknown' }
    },

    async setStreamHeaders() {
      // no-op nel browser
    },

    async pickM3u() {
      return null
    },

    async pickEpg() {
      return null
    },

    async openExternal(url) {
      window.open(url, '_blank', 'noopener')
    },

    async setWindowFullscreen() {
      return { ok: true }
    },

    async pairingStart() {
      // Anteprima: nessun server reale. Simula un URL e un submit via window.__pairingSubmit().
      return { ok: true, ip: '192.168.1.50', port: 8787, url: 'http://192.168.1.50:8787/' }
    },

    async pairingStop() {
      delete (window as unknown as { __pairingSubmit?: unknown }).__pairingSubmit
    },

    onPairingSubmit(listener) {
      ;(window as unknown as { __pairingSubmit?: (url: string, name?: string) => void }).__pairingSubmit =
        (url, name) => listener({ url, name: name || '' })
      return () => { delete (window as unknown as { __pairingSubmit?: unknown }).__pairingSubmit }
    },
  }

  window.iptv = api
}
