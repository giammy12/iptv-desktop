import { useMemo } from 'react'
import { Bookmark, Play } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'
import type { MediaFavorite, MediaType, ProgressMap } from '../../types'
import { continueWatching, progressPercent } from '../../lib/progress'
import { TvCard } from '../components/TvCard'

interface TvListProps {
  favorites: MediaFavorite[]
  progress: ProgressMap
  onOpenDetail: (card: MediaCard) => void
  onResume: (item: { mediaType: MediaType; id: number; season?: number; episode?: number }) => void
}

export function TvList({ favorites, progress, onOpenDetail, onResume }: TvListProps) {
  const resumeItems = useMemo(() => {
    return [...continueWatching(progress, 'movie'), ...continueWatching(progress, 'tv')]
      .sort((a, b) => b.entry.updatedAt.localeCompare(a.entry.updatedAt))
  }, [progress])

  const empty = favorites.length === 0 && resumeItems.length === 0

  if (empty) {
    return (
      <div className="tv-screen-error">
        <span className="tv-empty-icon"><Bookmark size={28} /></span>
        <strong>La tua lista è vuota</strong>
        <p>Aggiungi film e serie con “La mia lista” per ritrovarli qui.</p>
      </div>
    )
  }

  return (
    <div className="tv-mylist" data-focus-page>
      {resumeItems.length > 0 && (
        <section className="tvrow">
          <h2 className="tvrow-title">Continua a guardare</h2>
          <div className="tvrow-track" data-focus-row data-focus-scroller>
            {resumeItems.map(({ key, entry }) => (
              <button
                key={key}
                type="button"
                className="tvcard"
                data-focusable
                onClick={() => onResume({ mediaType: entry.mediaType as MediaType, id: entry.tmdbId as number, season: entry.season, episode: entry.episode })}
              >
                <div className="tvcard-poster">
                  {entry.poster ? <img src={entry.poster} alt="" draggable={false} /> : <span className="tvcard-fallback">{(entry.title || '?').slice(0, 2).toUpperCase()}</span>}
                  <span className="tvcard-overlay"><span className="tvcard-play"><Play size={22} fill="currentColor" /></span></span>
                  <span className="tvcard-progress"><span style={{ width: `${progressPercent(entry)}%` }} /></span>
                </div>
                <span className="tvcard-title">{entry.title || 'Senza titolo'}</span>
                {entry.mediaType === 'tv' && entry.season && entry.episode && (
                  <span className="tvcard-year">S{entry.season} · E{entry.episode}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {favorites.length > 0 && (
        <section className="tvrow">
          <h2 className="tvrow-title">La mia lista</h2>
          <div className="tv-grid">
            {favorites.map((item, index) => (
              <TvCard
                key={`${item.mediaType}-${item.id}`}
                card={{ id: item.id, mediaType: item.mediaType, title: item.title, poster: item.poster, year: item.year } as MediaCard}
                initial={resumeItems.length === 0 && index === 0}
                onSelect={() => onOpenDetail({ id: item.id, mediaType: item.mediaType, title: item.title, poster: item.poster, year: item.year } as MediaCard)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
