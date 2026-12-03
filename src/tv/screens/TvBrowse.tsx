import { useEffect, useMemo, useRef, useState } from 'react'
import { LoaderCircle, Play } from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import type { MediaCard } from '../../lib/tmdb'
import { continueWatching, progressPercent } from '../../lib/progress'
import { heroCandidates, sectionShelves, type Shelf } from '../catalog'
import { TvHero } from '../components/TvHero'
import { TvRow } from '../components/TvRow'

interface TvBrowseProps {
  mediaType: MediaType
  progress: ProgressMap
  inMyList: (card: MediaCard) => boolean
  onPlay: (card: MediaCard) => void
  onOpenDetail: (card: MediaCard) => void
  onToggleList: (card: MediaCard) => void
  onResume: (item: { mediaType: MediaType; id: number; season?: number; episode?: number }) => void
}

export function TvBrowse({ mediaType, progress, inMyList, onPlay, onOpenDetail, onToggleList, onResume }: TvBrowseProps) {
  const [hero, setHero] = useState<MediaCard[]>([])
  const [shelves, setShelves] = useState<Shelf[] | null>(null)
  const [error, setError] = useState('')
  const seq = useRef(0)

  useEffect(() => {
    const token = ++seq.current
    setHero([])
    setShelves(null)
    setError('')
    Promise.all([heroCandidates(mediaType), sectionShelves(mediaType)])
      .then(([heroItems, shelfList]) => {
        if (token !== seq.current) return
        setHero(heroItems)
        setShelves(shelfList)
      })
      .catch((reason: unknown) => {
        if (token !== seq.current) return
        setError(reason instanceof Error ? reason.message : 'Catalogo non disponibile')
        setShelves([])
      })
  }, [mediaType])

  const continueCards = useMemo(() => {
    return continueWatching(progress, mediaType).map(({ entry }) => ({
      card: {
        id: entry.tmdbId as number,
        mediaType,
        title: entry.title || 'Senza titolo',
        poster: entry.poster,
      } as MediaCard,
      season: entry.season,
      episode: entry.episode,
      percent: progressPercent(entry),
    })).filter((item) => Number.isFinite(item.card.id))
  }, [progress, mediaType])

  if (shelves === null) {
    return (
      <div className="tv-screen-loading"><LoaderCircle className="spin" size={34} /><span>Carico il catalogo…</span></div>
    )
  }

  if (error) {
    return <div className="tv-screen-error"><strong>Catalogo non disponibile</strong><p>{error}</p></div>
  }

  const heroHasFocusTarget = hero.length > 0

  return (
    <div className="tv-browse" data-focus-page>
      <TvHero
        items={hero}
        inMyList={inMyList}
        onPlay={onPlay}
        onInfo={onOpenDetail}
        onToggleList={onToggleList}
      />

      <div className="tv-rows">
        {continueCards.length > 0 && (
          <section className="tvrow">
            <h2 className="tvrow-title">Continua a guardare</h2>
            <div className="tvrow-track" data-focus-row data-focus-scroller>
              {continueCards.map((item) => (
                <button
                  key={`${item.card.id}-${item.season || 0}-${item.episode || 0}`}
                  type="button"
                  className="tvcard"
                  data-focusable
                  onClick={() => onResume({ mediaType, id: item.card.id, season: item.season, episode: item.episode })}
                >
                  <div className="tvcard-poster">
                    {item.card.poster ? <img src={item.card.poster} alt="" draggable={false} /> : <span className="tvcard-fallback">{item.card.title.slice(0, 2).toUpperCase()}</span>}
                    <span className="tvcard-overlay"><span className="tvcard-play"><Play size={22} fill="currentColor" /></span></span>
                    <span className="tvcard-progress"><span style={{ width: `${item.percent}%` }} /></span>
                  </div>
                  <span className="tvcard-title">{item.card.title}</span>
                  {mediaType === 'tv' && item.season && item.episode && (
                    <span className="tvcard-year">S{item.season} · E{item.episode}</span>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}

        {shelves.map((shelf, index) => (
          <TvRow
            key={shelf.id}
            shelf={shelf}
            progress={progress}
            firstInitial={!heroHasFocusTarget && continueCards.length === 0 && index === 0}
            onSelect={onOpenDetail}
          />
        ))}
      </div>
    </div>
  )
}
