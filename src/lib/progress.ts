import type { MediaType, ProgressMap, WatchProgress } from '../types'

export function progressKey(mediaType: MediaType, tmdbId: number, season?: number, episode?: number): string {
  if (mediaType === 'tv' && season && episode) return `tv:${tmdbId}:${season}:${episode}`
  return `movie:${tmdbId}`
}

export function isUnfinished(entry: WatchProgress | undefined): entry is WatchProgress {
  if (!entry || entry.position < 10) return false
  return entry.duration <= 0 || entry.position < entry.duration - 30
}

export function resumePosition(entry: WatchProgress | undefined, duration: number): number {
  if (!entry || entry.position < 10) return 0
  const total = duration > 0 ? duration : entry.duration
  if (total > 0 && entry.position > total - 20) return 0
  return entry.position
}

export function progressPercent(entry: WatchProgress | undefined): number {
  if (!entry || entry.duration <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((entry.position / entry.duration) * 100)))
}

export interface ContinueItem {
  key: string
  entry: WatchProgress
}

export function continueWatching(progress: ProgressMap, mediaType: MediaType, limit = 12): ContinueItem[] {
  const byTitle = new Map<string, ContinueItem>()
  const entries = Object.entries(progress)
    .filter(([, entry]) => entry.mediaType === mediaType && isUnfinished(entry))
    .sort((left, right) => right[1].updatedAt.localeCompare(left[1].updatedAt))
  for (const [key, entry] of entries) {
    const identity = `${mediaType}:${entry.tmdbId ?? key}`
    if (byTitle.has(identity)) continue
    byTitle.set(identity, { key, entry })
    if (byTitle.size >= limit) break
  }
  return [...byTitle.values()]
}

export function episodeProgress(progress: ProgressMap, tmdbId: number, season: number, episode: number): WatchProgress | undefined {
  return progress[progressKey('tv', tmdbId, season, episode)]
}

export function seriesResume(progress: ProgressMap, tmdbId: number): { season: number; episode: number; entry: WatchProgress } | undefined {
  let best: { season: number; episode: number; entry: WatchProgress } | undefined
  for (const [key, entry] of Object.entries(progress)) {
    if (entry.mediaType !== 'tv' || entry.tmdbId !== tmdbId) continue
    if (!key.startsWith(`tv:${tmdbId}:`)) continue
    if (!isUnfinished(entry)) continue
    if (!best || entry.updatedAt > best.entry.updatedAt) {
      best = { season: entry.season || 1, episode: entry.episode || 1, entry }
    }
  }
  return best
}

export function hasSeriesProgress(progress: ProgressMap, tmdbId: number): boolean {
  return Object.entries(progress).some(([key, entry]) => key.startsWith(`tv:${tmdbId}:`) && isUnfinished(entry))
}

export function nextEpisode(episodes: Array<{ episode_number: number }>, current: number): number | undefined {
  const sorted = [...episodes].sort((left, right) => left.episode_number - right.episode_number)
  const index = sorted.findIndex((episode) => episode.episode_number === current)
  if (index < 0) return undefined
  return sorted[index + 1]?.episode_number
}
