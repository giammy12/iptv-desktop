import type { MediaType } from '../types'

export const VIXSRC_ORIGIN = 'https://vixsrc.to'

const PLAYER_PARAMS: Record<string, string> = {
  lang: 'it',
  autoplay: 'false',
  primaryColor: 'B20710',
  secondaryColor: '170000',
}

export interface StreamTarget {
  mediaType: MediaType
  tmdbId: number
  season?: number
  episode?: number
  startAt?: number
}

export function buildStreamUrl(target: StreamTarget): string {
  const params = new URLSearchParams(PLAYER_PARAMS)
  if (target.startAt && target.startAt > 0) params.set('startAt', String(Math.floor(target.startAt)))
  const query = params.toString()
  if (target.mediaType === 'tv' && target.season && target.episode) {
    return `${VIXSRC_ORIGIN}/tv/${target.tmdbId}/${target.season}/${target.episode}?${query}`
  }
  return `${VIXSRC_ORIGIN}/movie/${target.tmdbId}?${query}`
}

export interface ProviderEvent {
  event: string
  currentTime: number
  duration: number
}

function normalizeRaw(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

export function parseProviderMessage(data: unknown): ProviderEvent | undefined {
  let record = asRecord(normalizeRaw(data))
  if (!record) return undefined
  if (record.type === 'PLAYER_EVENT' || record.type === 'player-event') {
    record = asRecord(normalizeRaw(record.data ?? record.event))
    if (!record) return undefined
  }
  if (record.event && typeof record.event === 'object') {
    record = asRecord(record.event)
    if (!record) return undefined
  }
  const event = typeof record.event === 'string' ? record.event : undefined
  if (!event) return undefined
  const currentTime = Number(record.currentTime)
  const duration = Number(record.duration)
  return {
    event,
    currentTime: Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0,
    duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
  }
}
