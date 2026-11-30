import type { AppData, ProgressMap } from '../types'

export const emptyData: AppData = {
  version: 2,
  playlists: [],
  channels: [],
  favorites: [],
  epgSources: [],
  activeEpgId: null,
}

export function createId(): string {
  return crypto.randomUUID()
}

export function normalizeData(value: AppData | null): AppData {
  if (!value) return { ...emptyData }
  return {
    version: 2,
    playlists: Array.isArray(value.playlists) ? value.playlists : [],
    channels: Array.isArray(value.channels) ? value.channels : [],
    favorites: Array.isArray(value.favorites) ? value.favorites : [],
    epgSources: Array.isArray(value.epgSources) ? value.epgSources.map((source) => ({ ...source, programmes: source.programmes || [] })) : [],
    activeEpgId: value.activeEpgId || null,
  }
}

export function normalizeProgress(value: unknown): ProgressMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: ProgressMap = {}
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const position = Number(record.position)
    const duration = Number(record.duration)
    if (!Number.isFinite(position) || position < 0) continue
    const mediaType = record.mediaType === 'tv' || record.mediaType === 'movie' ? record.mediaType : undefined
    const season = Number(record.season)
    const episode = Number(record.episode)
    const tmdbId = Number(record.tmdbId)
    result[id] = {
      position: Math.max(0, position),
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
      title: typeof record.title === 'string' ? record.title : undefined,
      poster: typeof record.poster === 'string' ? record.poster : undefined,
      mediaType,
      season: Number.isFinite(season) && season > 0 ? season : undefined,
      episode: Number.isFinite(episode) && episode > 0 ? episode : undefined,
      tmdbId: Number.isFinite(tmdbId) && tmdbId > 0 ? tmdbId : undefined,
    }
  }
  return result
}

export function pruneProgress(progress: ProgressMap, channels: { id: string }[]): ProgressMap {
  const ids = new Set(channels.map((channel) => channel.id))
  const result: ProgressMap = {}
  for (const [id, entry] of Object.entries(progress)) {
    if (ids.has(id)) result[id] = entry
  }
  return result
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function encodeHost(host: string): string {
  const bytes = new TextEncoder().encode(host)
  let buffer = 0
  let bits = 0
  let output = ''
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xffffffff
    bits += 8
    while (bits >= 5) {
      output += BASE32[(buffer >>> (bits - 5)) & 31]
      bits -= 5
      buffer &= (1 << bits) - 1
    }
  }
  if (bits > 0) output += BASE32[(buffer << (5 - bits)) & 31]
  return output
}

export function encodeStreamHeaders(headers: Record<string, string>): string | undefined {
  if (Object.keys(headers).length === 0) return undefined
  const bytes = new TextEncoder().encode(JSON.stringify(headers))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function toStreamUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return rawUrl
    return `stream://${url.protocol.slice(0, -1)}.${encodeHost(url.host)}${url.pathname}${url.search}`
  } catch {
    return rawUrl
  }
}
