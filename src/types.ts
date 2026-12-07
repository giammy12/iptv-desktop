export type SourceType = 'url' | 'file'

export type MediaType = 'movie' | 'tv'

export interface WatchProgress {
  position: number
  duration: number
  updatedAt: string
  title?: string
  poster?: string
  mediaType?: MediaType
  season?: number
  episode?: number
  tmdbId?: number
}

export type ProgressMap = Record<string, WatchProgress>

export interface Playlist {
  id: string
  name: string
  type: SourceType
  url?: string
  fileName?: string
  channelCount: number
  lastUpdated?: string
  lastRefreshAttempt?: string
}

export interface Channel {
  id: string
  playlistId: string
  name: string
  url: string
  logo?: string
  group: string
  tvgId?: string
  tvgName?: string
  userAgent?: string
  referrer?: string
  headers?: Record<string, string>
  manifestType?: 'dash' | 'hls' | 'mpegts' | 'native'
  clearKey?: { keyId: string; key: string }
  clearKeys?: Record<string, string>
  subtitles?: Array<{ url: string; label?: string; language?: string }>
  position: number
}

export interface Programme {
  channel: string
  start: string
  stop: string
  title: string
  description?: string
}

export interface EpgSource {
  id: string
  name: string
  type: SourceType
  url?: string
  fileName?: string
  programmes: Programme[]
  lastUpdated?: string
}

export interface AppData {
  version: 2
  playlists: Playlist[]
  channels: Channel[]
  favorites: string[]
  epgSources: EpgSource[]
  activeEpgId: string | null
}

export interface NewPlaylistInput {
  type: SourceType
  name?: string
  url?: string
  fileName?: string
  content?: string
}

export interface NewEpgInput {
  type: SourceType
  name?: string
  url?: string
  fileName?: string
  content?: string
}

export type FetchTextResult =
  | { ok: true; content: string }
  | { ok: false; error: string }

export type StreamFormat = 'hls' | 'dash' | 'mpegts' | 'native' | 'html' | 'unknown' | 'unsupported'

export interface StreamProbeResult {
  format: StreamFormat
  finalUrl?: string
  contentType?: string
  referrer?: string
  error?: string
}

export type TmdbResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status?: number }

export type VodResolveResult =
  | { ok: true; url: string; referer: string; expiresAt?: number }
  | { ok: false; error: string }

export interface NativePlayerOptions {
  url: string
  title?: string
  startPosition?: number
  isLive?: boolean
  headers?: Record<string, string>
  userAgent?: string
  referer?: string
  manifestType?: 'dash' | 'hls' | 'mpegts' | 'native'
  clearKeys?: Record<string, string>
}

export interface NativePlayerEvent {
  type: 'progress' | 'finished'
  position: number
  duration: number
  ended: boolean
  error?: string
}

export interface AppSettings {
  tmdbApiKey?: string
}

export interface User {
  id: string
  email: string
  name: string
  createdAt: string
}

export type AuthResult =
  | { ok: true; user: User | null }
  | { ok: false; error: string }

export interface MediaFavorite {
  mediaType: MediaType
  id: number
  title: string
  poster?: string
  year?: string
  createdAt?: string
}

export type DataResult =
  | { ok: true; data: AppData }
  | { ok: false; error: string }

export type ProgressResult =
  | { ok: true; progress: ProgressMap }
  | { ok: false; error: string }

export type MediaFavoritesResult =
  | { ok: true; items: MediaFavorite[] }
  | { ok: false; error: string }

export interface OkResult {
  ok: boolean
  error?: string
}

export interface SettingsInfo extends AppSettings {
  tmdbConfigured: boolean
  tmdbKeySource: 'env' | 'settings' | 'default' | null
}

export interface DesktopApi {
  platform?: 'desktop' | 'android' | 'ios'
  desktopShell?: boolean
  nativePlayerOpen?: (options: NativePlayerOptions) => Promise<{
    ok: boolean
    error?: string
    position?: number
    duration?: number
    ended?: boolean
  }>
  onNativePlayerEvent?: (listener: (event: NativePlayerEvent) => void) => () => void
  loadData: () => Promise<DataResult>
  saveData: (data: AppData) => Promise<OkResult>
  loadProgress: () => Promise<ProgressResult>
  saveProgress: (progress: ProgressMap) => Promise<OkResult>
  loadMediaFavorites: () => Promise<MediaFavoritesResult>
  saveMediaFavorites: (items: MediaFavorite[]) => Promise<OkResult>
  authRegister: (input: { email: string; password: string; name?: string }) => Promise<AuthResult>
  authLogin: (input: { email: string; password: string }) => Promise<AuthResult>
  authRestore: () => Promise<AuthResult>
  authLogout: () => Promise<OkResult>
  fetchText: (url: string) => Promise<FetchTextResult>
  probeStream: (url: string, options?: { userAgent?: string; referrer?: string; headers?: Record<string, string> }) => Promise<StreamProbeResult>
  setStreamHeaders: (url: string, headers: Record<string, string>) => Promise<void>
  pickM3u: () => Promise<{ name: string; content: string } | null>
  pickEpg: () => Promise<{ name: string; content: string } | null>
  tmdbRequest: (endpoint: string, params?: Record<string, string | number>) => Promise<TmdbResult<unknown>>
  vodResolve: (input: { mediaType: MediaType; tmdbId: number; season?: number; episode?: number }) => Promise<VodResolveResult>
  getSettings: () => Promise<SettingsInfo>
  saveSettings: (settings: AppSettings) => Promise<SettingsInfo>
  openExternal: (url: string) => Promise<void>
  setWindowFullscreen: (value: boolean) => Promise<OkResult>
  onWindowFullscreenChange?: (listener: (value: boolean) => void) => () => void
  pairingStart?: (port?: number) => Promise<PairingStartResult>
  pairingStop?: () => Promise<void>
  onPairingSubmit?: (listener: (data: { url: string; name: string }) => void) => () => void
}

export type PairingStartResult =
  | { ok: true; ip: string; port: number; url: string }
  | { ok: false; error: string }
