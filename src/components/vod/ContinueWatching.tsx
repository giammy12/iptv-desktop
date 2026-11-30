import { Clock3 } from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import { continueWatching, progressPercent } from '../../lib/progress'
import { formatDuration } from '../../lib/format'
import { VodGrid } from './VodGrid'

interface ContinueWatchingProps {
  progress: ProgressMap
  onResume: (mediaType: MediaType, id: number, season?: number, episode?: number) => void
  onBrowse: () => void
}

function remainingLabel(position: number, duration: number): string | undefined {
  if (duration <= 0) return undefined
  const remaining = Math.max(0, duration - position)
  const label = formatDuration(remaining)
  return label ? `${label} rimasti` : undefined
}

function watchedLabel(position: number): string {
  const minutes = formatDuration(position)
  if (minutes) return `${minutes} visti`
  return `${Math.max(1, Math.round(position))} sec visti`
}

export function ContinueWatching({ progress, onResume, onBrowse }: ContinueWatchingProps) {
  const items = [...continueWatching(progress, 'movie'), ...continueWatching(progress, 'tv')]
    .sort((left, right) => right.entry.updatedAt.localeCompare(left.entry.updatedAt))
    .filter((item) => item.entry.tmdbId)
    .map((item) => {
      const entry = item.entry
      const episodeLabel = entry.mediaType === 'tv' && entry.season && entry.episode
        ? `S${entry.season} · E${entry.episode}`
        : 'Film'
      const remaining = remainingLabel(entry.position, entry.duration)
      return {
        card: {
          id: entry.tmdbId!,
          mediaType: entry.mediaType || 'movie',
          title: entry.title || 'Senza titolo',
          poster: entry.poster,
        },
        percent: progressPercent(entry),
        badge: watchedLabel(entry.position),
        subtitle: remaining ? `${episodeLabel} · ${remaining}` : episodeLabel,
        onResume: () => onResume(entry.mediaType || 'movie', entry.tmdbId!, entry.season, entry.episode),
      }
    })

  return (
    <div className="vod-view">
      <div className="vod-view-heading">
        <h2>Continua a guardare</h2>
        <p>La posizione viene salvata automaticamente, fino all’ultimo secondo visto.</p>
      </div>
      <VodGrid
        items={items}
        onSelect={(card) => {
          const match = items.find((item) => item.card.id === card.id && item.card.mediaType === card.mediaType)
          if (match) match.onResume()
        }}
        emptyIcon={<Clock3 size={26} />}
        emptyTitle="Niente da riprendere"
        emptyText="Quando inizi un film o un episodio, comparirà qui con il minutaggio salvato."
        actionLabel="Sfoglia il catalogo"
        onAction={onBrowse}
      />
    </div>
  )
}
