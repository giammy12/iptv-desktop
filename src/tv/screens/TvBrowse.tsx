import { useEffect, useMemo, useRef, useState } from 'react'
import { LoaderCircle, Play, RefreshCw } from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import type { MediaCard, TmdbGenre } from '../../lib/tmdb'
import { discover, mediaGenres } from '../../lib/tmdb'
import { continueWatching, progressKey, progressPercent } from '../../lib/progress'
import { heroCandidates, sectionShelves, type Shelf } from '../catalog'
import { TvCard } from '../components/TvCard'
import { TvHero } from '../components/TvHero'
import { TvRow } from '../components/TvRow'

interface TvGenreState {
  name: string
  cards: MediaCard[]
  page: number
  done: boolean
}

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

  const [genres, setGenres] = useState<TmdbGenre[]>([])
  const [genre, setGenre] = useState<number | null>(null)
  const [genreState, setGenreState] = useState<TvGenreState | null>(null)
  const [genreLoading, setGenreLoading] = useState(false)

  useEffect(() => {
    const token = ++seq.current
    setHero([])
    setShelves(null)
    setGenre(null)
    setGenreState(null)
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

  useEffect(() => {
    let active = true
    mediaGenres(mediaType)
      .then((result) => { if (active) setGenres(result.genres || []) })
      .catch(() => { if (active) setGenres([]) })
    return () => { active = false }
  }, [mediaType])

  useEffect(() => {
    if (genre === null) {
      setGenreState(null)
      return
    }
    let active = true
    const name = genres.find((item) => item.id === genre)?.name || 'Genere'
    setGenreState({ name, cards: [], page: 1, done: false })
    setGenreLoading(true)
    discover(mediaType, genre, 1)
      .then((result) => {
        if (!active) return
        const cards = (result.results || [])
          .filter((item) => item.id && (item.title || item.name))
          .map((item) => ({
            id: item.id,
            mediaType,
            title: item.title || item.name || 'Senza titolo',
            year: (item.release_date || item.first_air_date || '').slice(0, 4) || undefined,
            rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average : undefined,
            poster: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : undefined,
            backdrop: item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined,
            overview: item.overview || undefined,
          }))
        setGenreState({ name, cards, page: 1, done: (result.page || 1) >= (result.total_pages || 1) })
      })
      .catch(() => { if (active) setGenreState({ name, cards: [], page: 1, done: true }) })
      .finally(() => { if (active) setGenreLoading(false) })
    return () => { active = false }
  }, [genre, genres, mediaType])

  const loadMoreGenre = () => {
    if (!genreState || genreState.done || genreLoading || genre === null) return
    const nextPage = genreState.page + 1
    setGenreLoading(true)
    discover(mediaType, genre, nextPage)
      .then((result) => {
        const cards = (result.results || [])
          .filter((item) => item.id && (item.title || item.name))
          .map((item) => ({
            id: item.id,
            mediaType,
            title: item.title || item.name || 'Senza titolo',
            year: (item.release_date || item.first_air_date || '').slice(0, 4) || undefined,
            rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average : undefined,
            poster: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : undefined,
            backdrop: item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined,
            overview: item.overview || undefined,
          }))
        setGenreState((state) => state
          ? { name: state.name, cards: [...state.cards, ...cards], page: nextPage, done: (result.page || nextPage) >= (result.total_pages || 1) }
          : state)
      })
      .catch(() => { /* lascia lo stato attuale */ })
      .finally(() => setGenreLoading(false))
  }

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
        <section className="tvrow tvrow--genres">
          <h2 className="tvrow-title">Sfoglia per genere</h2>
          <div className="tvrow-track tv-genre-track" data-focus-row data-focus-scroller>
            <button
              type="button"
              className={`tv-genre ${genre === null ? 'is-active' : ''}`}
              data-focusable
              onClick={() => setGenre(null)}
            >
              Tutti
            </button>
            {genres.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`tv-genre ${genre === item.id ? 'is-active' : ''}`}
                data-focusable
                onClick={() => setGenre(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
        </section>

        {genre !== null && genreState && (
          <section className="tvrow tvrow--grid">
            <h2 className="tvrow-title">
              {genreState.name}
              {genreState.cards.length > 0 && <span className="tvrow-count">{genreState.cards.length} titoli</span>}
            </h2>
            {genreState.cards.length > 0 ? (
              <div className="tv-grid tv-grid--browse">
                {genreState.cards.map((card) => (
                  <TvCard
                    key={`${card.mediaType}-${card.id}`}
                    card={card}
                    progress={progressPercent(progress[progressKey(card.mediaType, card.id)])}
                    onSelect={() => onOpenDetail(card)}
                  />
                ))}
              </div>
            ) : (
              <div className="tvrow-loading"><LoaderCircle className="spin" size={20} /></div>
            )}
            {!genreState.done && genreState.cards.length > 0 && (
              <button type="button" className="tvbtn tvbtn--more" data-focusable onClick={loadMoreGenre} disabled={genreLoading}>
                <RefreshCw className={genreLoading ? 'spin' : ''} size={16} />{genreLoading ? 'Carico…' : 'Carica altri titoli'}
              </button>
            )}
          </section>
        )}

        {genre === null && continueCards.length > 0 && (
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

        {genre === null && shelves.map((shelf, index) => (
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
