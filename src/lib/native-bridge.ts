import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Preferences } from '@capacitor/preferences'
import type {
  AppData,
  AppSettings,
  DesktopApi,
  MediaFavorite,
  NativePlayerEvent,
  NativePlayerOptions,
  ProgressMap,
  SettingsInfo,
  User,
  VodResolveResult,
} from '../types'

const DEFAULT_TMDB_API_KEY = '01f45505f878c38cde9fed9c396f9e9a'
const DATA_DIRECTORY = 'iptv'
const SESSION_KEY = 'iptv.session'
const SETTINGS_KEY = 'iptv.settings'
const PBKDF2_ITERATIONS = 150_000
const PLATFORM_USER_AGENT = 'Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

interface StoredUser {
  id: string
  email: string
  name: string
  salt: string
  hash: string
  iterations: number
  createdAt: string
}

interface NativePlayerPlugin {
  open(options: NativePlayerOptions): Promise<{ ok: boolean; error?: string }>
  addListener(eventName: 'progress' | 'finished', listener: (event: NativePlayerEvent) => void): Promise<{ remove: () => Promise<void> }>
}

const NativePlayer = registerPlugin<NativePlayerPlugin>('NativePlayer')

interface PairingPlugin {
  start(options: { port?: number }): Promise<{ ok: boolean; ip?: string; port?: number; url?: string; error?: string }>
  stop(): Promise<void>
  addListener(eventName: 'submit', listener: (event: { url: string; name: string }) => void): Promise<{ remove: () => Promise<void> }>
}

const Pairing = registerPlugin<PairingPlugin>('Pairing')

interface VodExtractorPlugin {
  extract(options: { pageUrl: string; apiUrl: string }): Promise<{ ok: boolean; html?: string; error?: string }>
}

const VodExtractor = registerPlugin<VodExtractorPlugin>('VodExtractor')

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function derivePassword(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    key,
    256,
  )
  return bytesToBase64(new Uint8Array(bits))
}

async function hashPassword(password: string): Promise<{ salt: string; hash: string; iterations: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derivePassword(password, salt, PBKDF2_ITERATIONS)
  return { salt: bytesToBase64(salt), hash, iterations: PBKDF2_ITERATIONS }
}

async function verifyPassword(password: string, user: StoredUser): Promise<boolean> {
  const derived = await derivePassword(password, base64ToBytes(user.salt), user.iterations)
  if (derived.length !== user.hash.length) return false
  let mismatch = 0
  for (let index = 0; index < derived.length; index += 1) mismatch |= derived.charCodeAt(index) ^ user.hash.charCodeAt(index)
  return mismatch === 0
}

function publicUser(user: StoredUser): User {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt }
}

async function ensureDirectory(): Promise<void> {
  try {
    await Filesystem.mkdir({ path: DATA_DIRECTORY, directory: Directory.Data, recursive: true })
  } catch {
    // Esiste già.
  }
}

async function readText(name: string): Promise<string | null> {
  try {
    const result = await Filesystem.readFile({ path: `${DATA_DIRECTORY}/${name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
    return typeof result.data === 'string' ? result.data : null
  } catch {
    return null
  }
}

async function writeText(name: string, content: string): Promise<void> {
  await ensureDirectory()
  await Filesystem.writeFile({
    path: `${DATA_DIRECTORY}/${name}`,
    directory: Directory.Data,
    encoding: Encoding.UTF8,
    data: content,
    recursive: true,
  })
}

async function readJson<T>(name: string, fallback: T): Promise<T> {
  const raw = await readText(name)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

async function writeJson(name: string, value: unknown): Promise<void> {
  await writeText(name, JSON.stringify(value))
}

async function getUsers(): Promise<StoredUser[]> {
  return readJson<StoredUser[]>('users.json', [])
}

async function saveUsers(users: StoredUser[]): Promise<void> {
  await writeJson('users.json', users)
}

async function getSessionUserId(): Promise<string | null> {
  const { value } = await Preferences.get({ key: SESSION_KEY })
  return value || null
}

async function currentUser(): Promise<StoredUser | null> {
  const id = await getSessionUserId()
  if (!id) return null
  const users = await getUsers()
  return users.find((user) => user.id === id) || null
}

async function requireCurrentUser(): Promise<StoredUser> {
  const user = await currentUser()
  if (!user) throw new Error('unauthorized')
  return user
}

interface HttpResponse {
  status: number
  headers: Record<string, string>
  body: string
}

async function httpRequest(url: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<HttpResponse> {
  const response = await CapacitorHttp.request({
    url,
    method: options.method || 'GET',
    headers: options.headers || {},
    data: options.body,
    responseType: 'text',
    connectTimeout: 20_000,
    readTimeout: 30_000,
  })
  return {
    status: response.status,
    headers: (response.headers || {}) as Record<string, string>,
    body: typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? ''),
  }
}

const vodResolveCache = new Map<string, { result: VodResolveResult; timestamp: number }>()

interface MasterPlaylist {
  url: string
  token?: string
  expires?: string
  asn?: string
}

/**
 * Estrae il manifest HLS dall'HTML della pagina embed di vixsrc. Gestisce la
 * struttura `window.masterPlaylist = { params: { token, expires }, url }` con
 * virgolette singole o doppie, e un eventuale `window.streams`.
 */
function extractMasterPlaylist(html: string): MasterPlaylist | undefined {
  const start = html.indexOf('masterPlaylist')
  const block = start >= 0 ? html.slice(start, start + 6000) : html
  const pick = (name: string): string | undefined => {
    const re = new RegExp(`["']?${name}["']?\\s*:\\s*["']([^"']+)["']`, 'i')
    return re.exec(block)?.[1]
  }
  const token = pick('token')
  const expires = pick('expires')
  const asn = pick('asn') || ''
  let playlist = /\burl\s*:\s*["']([^"']+)["']/i.exec(block)?.[1]
  if (!playlist) {
    const streamsMatch = /window\.streams\s*=\s*(\[[\s\S]*?\]);/.exec(html)
    if (streamsMatch) {
      try {
        const streams = JSON.parse(streamsMatch[1]) as Array<{ active?: boolean; url?: string }>
        playlist = (streams.find((stream) => stream.active) || streams[0])?.url
      } catch { playlist = undefined }
    }
  }
  if (!playlist) playlist = /https?:\/\/[^"'\s]+\.m3u8[^"'\s]*/i.exec(html)?.[0]
  if (!playlist) return undefined
  return { url: playlist, token, expires, asn }
}

function buildPlaylistUrl(master: MasterPlaylist): string {
  const url = new URL(master.url, 'https://vixsrc.to')
  if (master.token) url.searchParams.set('token', master.token)
  if (master.expires) url.searchParams.set('expires', master.expires)
  if (master.asn) url.searchParams.set('asn', master.asn)
  // Stesso parametro usato dalla versione desktop che funziona: il CDN
  // risponde 403 se manca o se si usa un valore diverso (es. h=1).
  if (!url.searchParams.has('cf')) url.searchParams.set('cf', '1')
  return url.href
}

async function resolveVodStream(input: { mediaType: string; tmdbId: number; season?: number; episode?: number }): Promise<VodResolveResult> {
  const mediaType = input.mediaType === 'tv' ? 'tv' : 'movie'
  const tmdbId = Number(input.tmdbId)
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { ok: false, error: 'Identificativo non valido' }
  const season = mediaType === 'tv' ? Math.max(1, Number(input.season) || 1) : 0
  const episode = mediaType === 'tv' ? Math.max(1, Number(input.episode) || 1) : 0
  const cacheKey = `${mediaType}:${tmdbId}:${season}:${episode}`
  const cached = vodResolveCache.get(cacheKey)
  if (cached && cached.result.ok && Date.now() - cached.timestamp < 4 * 60 * 1000) return cached.result

  const pagePath = mediaType === 'tv'
    ? `/tv/${tmdbId}/${season}/${episode}`
    : `/movie/${tmdbId}`
  const apiPath = mediaType === 'tv'
    ? `/api/tv/${tmdbId}/${season}/${episode}`
    : `/api/movie/${tmdbId}`

  try {
    // Estrazione del SOLO manifest tramite una WebView headless (Chromium): la
    // WebView entra nell'origine vixsrc.to e fa un fetch same-origin /api -> /embed
    // (passa Cloudflare, nessun CORS), restituendo l'HTML con window.masterPlaylist.
    // Non si vede ed è distrutta subito: la riproduzione è poi sul player nativo
    // ExoPlayer, con i nostri comandi e la nostra barra di avanzamento.
    const extracted = await VodExtractor.extract({
      pageUrl: `https://vixsrc.to${pagePath}?lang=it`,
      apiUrl: `https://vixsrc.to${apiPath}?lang=it`,
    })

    if (!extracted.ok || !extracted.html) {
      return { ok: false, error: extracted.error || 'Manifest del provider non riconosciuto (il sito potrebbe aver cambiato formato).' }
    }

    const master = extractMasterPlaylist(extracted.html)
    if (!master || !master.token || !master.expires) {
      return { ok: false, error: 'Manifest del provider non riconosciuto (token mancante o formato cambiato).' }
    }

    const result: VodResolveResult = {
      ok: true,
      url: buildPlaylistUrl(master),
      referer: 'https://vixsrc.to/',
      expiresAt: master.expires ? Number(master.expires) * 1000 || undefined : undefined,
    }
    vodResolveCache.set(cacheKey, { result, timestamp: Date.now() })
    return result
  } catch (error) {
    return { ok: false, error: `Provider non raggiungibile: ${error instanceof Error ? error.message : 'errore di rete'}` }
  }
}

export async function installNativeBridge(): Promise<void> {
  if (window.iptv) return

  const tmdbCache = new Map<string, unknown>()

  const api: DesktopApi = {
    platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android',

    async authRegister(input) {
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '')
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: 'invalid_email' }
      if (password.length < 8) return { ok: false, error: 'weak_password' }
      const users = await getUsers()
      if (users.some((user) => user.email === email)) return { ok: false, error: 'email_in_use' }
      const credentials = await hashPassword(password)
      const user: StoredUser = {
        id: crypto.randomUUID(),
        email,
        name: String(input.name || '').trim().slice(0, 80),
        salt: credentials.salt,
        hash: credentials.hash,
        iterations: credentials.iterations,
        createdAt: new Date().toISOString(),
      }
      users.push(user)
      await saveUsers(users)
      await Preferences.set({ key: SESSION_KEY, value: user.id })
      return { ok: true, user: publicUser(user) }
    },

    async authLogin(input) {
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '')
      const users = await getUsers()
      const user = users.find((item) => item.email === email)
      if (!user || !(await verifyPassword(password, user))) return { ok: false, error: 'invalid_credentials' }
      await Preferences.set({ key: SESSION_KEY, value: user.id })
      return { ok: true, user: publicUser(user) }
    },

    async authRestore() {
      const user = await currentUser()
      return { ok: true, user: user ? publicUser(user) : null }
    },

    async authLogout() {
      await Preferences.remove({ key: SESSION_KEY })
      return { ok: true }
    },

    async loadData() {
      try {
        const user = await requireCurrentUser()
        const data = await readJson<AppData>(`data-${user.id}.json`, {
          version: 2,
          playlists: [],
          channels: [],
          favorites: [],
          epgSources: [],
          activeEpgId: null,
        })
        return { ok: true, data }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
      }
    },

    async saveData(data) {
      try {
        const user = await requireCurrentUser()
        await writeJson(`data-${user.id}.json`, data)
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
      }
    },

    async loadProgress() {
      try {
        const user = await requireCurrentUser()
        return { ok: true, progress: await readJson<ProgressMap>(`progress-${user.id}.json`, {}) }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
      }
    },

    async saveProgress(progress) {
      try {
        const user = await requireCurrentUser()
        await writeJson(`progress-${user.id}.json`, progress)
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
      }
    },

    async loadMediaFavorites() {
      try {
        const user = await requireCurrentUser()
        return { ok: true, items: await readJson<MediaFavorite[]>(`media-favorites-${user.id}.json`, []) }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
      }
    },

    async saveMediaFavorites(items) {
      try {
        const user = await requireCurrentUser()
        await writeJson(`media-favorites-${user.id}.json`, items)
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
      }
    },

    async getSettings(): Promise<SettingsInfo> {
      const { value } = await Preferences.get({ key: SETTINGS_KEY })
      let stored: AppSettings = {}
      try { stored = value ? JSON.parse(value) as AppSettings : {} } catch { stored = {} }
      return {
        tmdbApiKey: stored.tmdbApiKey || '',
        tmdbConfigured: true,
        tmdbKeySource: stored.tmdbApiKey ? 'settings' : 'default',
      }
    },

    async saveSettings(settings) {
      const { value } = await Preferences.get({ key: SETTINGS_KEY })
      let stored: AppSettings = {}
      try { stored = value ? JSON.parse(value) as AppSettings : {} } catch { stored = {} }
      if (settings.tmdbApiKey !== undefined) stored.tmdbApiKey = settings.tmdbApiKey.trim()
      await Preferences.set({ key: SETTINGS_KEY, value: JSON.stringify(stored) })
      return api.getSettings()
    },

    async tmdbRequest(endpoint, params) {
      if (!/^\/[a-z0-9/_-]+$/i.test(endpoint)) return { ok: false, error: 'Endpoint TMDB non valido' }
      const { value } = await Preferences.get({ key: SETTINGS_KEY })
      let stored: AppSettings = {}
      try { stored = value ? JSON.parse(value) as AppSettings : {} } catch { stored = {} }
      const key = stored.tmdbApiKey || DEFAULT_TMDB_API_KEY
      const query = new URLSearchParams({ api_key: key, language: 'it-IT' })
      for (const [name, value] of Object.entries(params || {})) {
        if (value === undefined || value === null || value === '') continue
        query.set(name, String(value))
      }
      const url = `https://api.themoviedb.org/3${endpoint}?${query.toString()}`
      if (tmdbCache.has(url)) return { ok: true, data: tmdbCache.get(url) }
      try {
        const response = await httpRequest(url, { headers: { Accept: 'application/json' } })
        if (response.status === 401) return { ok: false, error: 'Chiave API TMDB non valida', status: 401 }
        if (response.status === 404) return { ok: false, error: 'Contenuto non trovato su TMDB', status: 404 }
        if (response.status < 200 || response.status >= 300) return { ok: false, error: `TMDB ha risposto con stato ${response.status}`, status: response.status }
        const data = JSON.parse(response.body)
        tmdbCache.set(url, data)
        return { ok: true, data }
      } catch (error) {
        return { ok: false, error: `Connessione a TMDB non riuscita: ${error instanceof Error ? error.message : 'errore di rete'}` }
      }
    },

    vodResolve: resolveVodStream,

    async fetchText(url) {
      try {
        const response = await httpRequest(url, { headers: { 'User-Agent': PLATFORM_USER_AGENT } })
        if (response.status < 200 || response.status >= 300) return { ok: false, error: `HTTP ${response.status}` }
        return { ok: true, content: response.body }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Download non riuscito' }
      }
    },

    async probeStream() {
      return { format: 'unknown' }
    },

    async setStreamHeaders() {
      // Il player nativo applica header e UA direttamente a ExoPlayer.
    },

    async pickM3u() {
      return null
    },

    async pickEpg() {
      return null
    },

    async openExternal(url) {
      await Browser.open({ url })
    },

    async pairingStart(port) {
      try {
        const result = await Pairing.start({ port: port ?? 8787 })
        if (!result.ok || !result.url) return { ok: false, error: result.error || 'Server locale non avviato' }
        return { ok: true, ip: result.ip || '', port: result.port || 0, url: result.url }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Server locale non avviato' }
      }
    },

    async pairingStop() {
      try { await Pairing.stop() } catch { /* già fermo */ }
    },

    onPairingSubmit(listener) {
      const handle = Pairing.addListener('submit', (event) => listener({ url: event.url, name: event.name }))
      return () => { void handle.then((item) => item.remove()) }
    },

    async setWindowFullscreen() {
      // Su Android TV l'app è già fullscreen/immersiva.
      return { ok: true }
    },

    async nativePlayerOpen(options) {
      try {
        return await NativePlayer.open(options)
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Player nativo non disponibile' }
      }
    },

    onNativePlayerEvent(listener) {
      const handles: Array<Promise<{ remove: () => Promise<void> }>> = []
      handles.push(NativePlayer.addListener('progress', (event) => listener({ ...event, type: 'progress' })))
      handles.push(NativePlayer.addListener('finished', (event) => listener({ ...event, type: 'finished' })))
      return () => {
        for (const handle of handles) void handle.then((item) => item.remove())
      }
    },
  }

  window.iptv = api

  CapacitorApp.addListener('backButton', () => {
    const event = new CustomEvent('iptv:back', { cancelable: true })
    const handled = !window.dispatchEvent(event)
    if (!handled) void CapacitorApp.exitApp()
  })

  CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) window.dispatchEvent(new Event('iptv:focus-first'))
  })
}
