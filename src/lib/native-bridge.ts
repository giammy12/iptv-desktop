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

const PROVIDER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

function providerHeaders(accept: string): Record<string, string> {
  return {
    'User-Agent': PROVIDER_USER_AGENT,
    Referer: 'https://vixsrc.to/',
    Origin: 'https://vixsrc.to',
    Accept: accept,
    'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
  }
}

async function providerRequest(url: string, accept: string) {
  let last = await httpRequest(url, { headers: providerHeaders(accept) })
  if (last.status === 403 || last.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 600))
    last = await httpRequest(url, {
      headers: { ...providerHeaders(accept), Referer: url, Origin: 'https://vixsrc.to' },
    })
  }
  return last
}

const vodResolveCache = new Map<string, { result: VodResolveResult; timestamp: number }>()

async function resolveVodStream(input: { mediaType: string; tmdbId: number; season?: number; episode?: number }): Promise<VodResolveResult> {
  const mediaType = input.mediaType === 'tv' ? 'tv' : 'movie'
  const tmdbId = Number(input.tmdbId)
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { ok: false, error: 'Identificativo non valido' }
  const season = mediaType === 'tv' ? Math.max(1, Number(input.season) || 1) : 0
  const episode = mediaType === 'tv' ? Math.max(1, Number(input.episode) || 1) : 0
  const cacheKey = `${mediaType}:${tmdbId}:${season}:${episode}`
  const cached = vodResolveCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < 5 * 60 * 1000) return cached.result
  const apiPath = mediaType === 'tv'
    ? `/api/tv/${tmdbId}/${season}/${episode}?lang=it`
    : `/api/movie/${tmdbId}?lang=it`
  try {
    const api = await providerRequest(`https://vixsrc.to${apiPath}`, 'application/json, text/plain, */*')
    if (api.status === 404) return { ok: false, error: 'Contenuto non disponibile sul provider' }
    if (api.status < 200 || api.status >= 300) return { ok: false, error: `Provider non disponibile (HTTP ${api.status})` }
    const payload = JSON.parse(api.body) as { src?: string }
    if (!payload.src) return { ok: false, error: 'Risposta del provider non valida' }
    const embedUrl = new URL(payload.src, 'https://vixsrc.to')
    const embed = await providerRequest(embedUrl.href, 'text/html,application/xhtml+xml')
    if (embed.status < 200 || embed.status >= 300) return { ok: false, error: `Player del provider non disponibile (HTTP ${embed.status})` }
    const html = embed.body
    const blockStart = html.indexOf('window.masterPlaylist')
    const block = blockStart >= 0 ? html.slice(blockStart, blockStart + 4000) : ''
    const token = /'token'\s*:\s*'([^']+)'/.exec(block)?.[1]
    const expires = /'expires'\s*:\s*'([^']+)'/.exec(block)?.[1]
    const asn = /'asn'\s*:\s*'([^']*)'/.exec(block)?.[1] || ''
    let playlist = /url\s*:\s*'([^']+)'/.exec(block)?.[1]
    if (!playlist) {
      const streamsMatch = /window\.streams\s*=\s*(\[[\s\S]*?\]);/.exec(html)
      if (streamsMatch) {
        try {
          const streams = JSON.parse(streamsMatch[1]) as Array<{ active?: boolean; url?: string }>
          playlist = (streams.find((stream) => stream.active) || streams[0])?.url
        } catch {
          playlist = undefined
        }
      }
    }
    if (!playlist || !token || !expires) return { ok: false, error: 'Manifest del provider non riconosciuto' }
    const url = new URL(playlist)
    url.searchParams.set('token', token)
    url.searchParams.set('expires', expires)
    if (asn) url.searchParams.set('asn', asn)
    url.searchParams.set('cf', '1')
    const result: VodResolveResult = { ok: true, url: url.href, referer: 'https://vixsrc.to/', expiresAt: Number(expires) * 1000 || undefined }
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
