import { useEffect, useMemo, useRef, useState } from 'react'
import { CircleAlert, LoaderCircle, Popcorn, RefreshCw, Settings, Sparkles } from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import {
  discover,
  mediaGenres,
  mediaList,
  toCards,
  type MediaCard,
  type TmdbGenre,
} from '../../lib/tmdb'
import { continueWatching, progressKey, progressPercent, seriesResume } from '../../lib/progress'
import { describeSmartSearch, smartSearch } from '../../lib/search'
import { VodCard } from './VodCard'
import { VodHero } from './VodHero'
import { VodRow, type VodRowItem } from './VodRow'

interface BrowseRow {
  key: string
  title: string
  cards: MediaCard[]
  resumable?: boolean
  subtitles?: Record<number, string>
}

interface VodBrowseProps {
  mediaType: MediaType
  query: string
  progress: ProgressMap
  tmdbConfigured: boolean
  onOpen: (mediaType: MediaType, id: number) => void
  onResume: (mediaType: MediaType, id: number, season?: number, episode?: number) => void
  onOpenSettings: () => void
}

const MOVIE_CATEGORIES: Array<['now_playing' | 'popular' | 'top_rated', string]> = [
  ['now_playing', 'Al cinema'],
  ['popular', 'Film popolari'],
  ['top_rated', 'I più votati'],
]

const TV_CATEGORIES: Array<['popular' | 'on_the_air' | 'top_rated', string]> = [
  ['popular', 'Serie popolari'],
  ['on_the_air', 'In onda adesso'],
  ['top_rated', 'Le più votate'],
]

export function VodBrowse({ mediaType, query, progress, tmdbConfigured, onOpen, onResume, onOpenSettings }: VodBrowseProps) {
  const [genres, setGenres] = useState<TmdbGenre[]>([])
  const genresRef = useRef<TmdbGenre[]>([])
  const [genre, setGenre] = useState<number | null>(null)
  const [rows, setRows] = useState<BrowseRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)
  const [visibleRows, setVisibleRows] = useState(3)

  const [searchResult, setSearchResult] = useState<{ title: string; hint?: string; cards: MediaCard[] } | null>(null)
  const [genreState, setGenreState] = useState<{ name: string; cards: MediaCard[]; page: number; done: boolean } | null>(null)

  useEffect(() => {
    setGenre(null)
    setRows([])
    setError('')
  }, [mediaType])

  useEffect(() => {
    let active = true
    genresRef.current = []
    setGenres([])
    mediaGenres(mediaType)
      .then((result) => {
        if (!active) return
        const list = result.genres || []
        genresRef.current = list
        setGenres(list)
      })
      .catch(() => { if (active) setGenres([]) })
    return () => { active = false }
  }, [mediaType])

  const percentFor = useMemo(() => (card: MediaCard) => {
    if (card.mediaType === 'movie') return progressPercent(progress[progressKey('movie', card.id)])
    const resume = seriesResume(progress, card.id)
    return resume ? progressPercent(resume.entry) : 0
  }, [progress])

  // Ricerca "intelligente": titolo + argomento (keyword TMDB) + generi.
  useEffect(() => {
    if (!tmdbConfigured) return
    let active = true
    const trimmed = query.trim()
    setGenreState(null)
    if (!trimmed) {
      setSearchResult(null)
      return
    }
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError('')
      setRows([])
      smartSearch(trimmed, { mediaType })
        .then((result) => {
          if (!active) return
          setSearchResult({
            title: `Risultati per “${trimmed}”`,
            hint: describeSmartSearch(result) || undefined,
            cards: result.cards,
          })
        })
        .catch((reason: unknown) => {
          if (active) setError(reason instanceof Error ? reason.message : 'Ricerca non riuscita')
        })
        .finally(() => { if (active) setLoading(false) })
    }, 400)
    return () => { active = false; window.clearTimeout(timer) }
  }, [mediaType, query, tmdbConfigured])

  // Selezione di un genere: griglia con paginazione.
  useEffect(() => {
    if (!tmdbConfigured || genre === null) {
      setGenreState(null)
      return
    }
    let active = true
    const name = genresRef.current.find((item) => item.id === genre)?.name || 'Genere'
    setGenreState({ name, cards: [], page: 1, done: false })
    setLoading(true)
    discover(mediaType, genre, 1)
      .then((result) => {
        if (!active) return
        const cards = toCards(result.results || [], mediaType)
        setGenreState({ name, cards, page: 1, done: (result.page || 1) >= (result.total_pages || 1) })
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Caricamento non riuscito') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [genre, mediaType, tmdbConfigured])

  const loadMoreGenre = () => {
    const current = genreState
    if (!current || current.done || loading || genre === null) return
    const nextPage = current.page + 1
    setLoading(true)
    discover(mediaType, genre, nextPage)
      .then((result) => {
        const cards = toCards(result.results || [], mediaType)
        setGenreState((state) => state
          ? { name: state.name, cards: [...state.cards, ...cards], page: nextPage, done: (result.page || nextPage) >= (result.total_pages || 1) }
          : state)
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Caricamento non riuscito'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (!tmdbConfigured) return
    const trimmed = query.trim()
    if (trimmed || genre !== null) return
    let active = true

    const load = async (): Promise<BrowseRow[]> => {
      const next: BrowseRow[] = []
      const resumable = continueWatching(progress, mediaType).filter((item) => item.entry.tmdbId)
      if (resumable.length > 0) {
        const subtitles: Record<number, string> = {}
        for (const item of resumable) {
          const id = item.entry.tmdbId!
          if (mediaType === 'tv' && item.entry.season && item.entry.episode) {
            subtitles[id] = `S${item.entry.season} · E${item.entry.episode}`
          }
        }
        next.push({
          key: 'continue',
          title: 'Continua a guardare',
          resumable: true,
          subtitles,
          cards: resumable.map((item) => ({
            id: item.entry.tmdbId!,
            mediaType,
            title: item.entry.title || 'Senza titolo',
            poster: item.entry.poster,
          })),
        })
      }
      const categories = mediaType === 'movie' ? MOVIE_CATEGORIES : TV_CATEGORIES
      const results = await Promise.allSettled(categories.map(([category]) => mediaList(mediaType, category)))
      results.forEach((result, index) => {
        if (result.status !== 'fulfilled') return
        const cards = toCards(result.value.results || [], mediaType)
        if (cards.length > 0) next.push({ key: categories[index][0], title: categories[index][1], cards })
      })
      if (next.length === 0) throw new Error('Nessun contenuto disponibile da TMDB')
      return next
    }

    const timer = window.setTimeout(() => {
      setLoading(true)
      setError('')
      load()
        .then((result) => { if (active) setRows(result) })
        .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Caricamento non riuscito') })
        .finally(() => { if (active) setLoading(false) })
    }, trimmed ? 400 : 0)

    return () => { active = false; window.clearTimeout(timer) }
  }, [genre, mediaType, progress, query, reloadToken, tmdbConfigured])

  useEffect(() => { setVisibleRows(3) }, [genre, mediaType, query])

  const resumeTarget = (card: MediaCard) => {
    const candidates = Object.values(progress)
      .filter((item) => item.tmdbId === card.id && item.mediaType === mediaType)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    return candidates[0]
  }

  const handleSelect = (row: BrowseRow, card: MediaCard) => {
    if (row.resumable) {
      const entry = resumeTarget(card)
      onResume(mediaType, card.id, entry?.season, entry?.episode)
      return
    }
    onOpen(card.mediaType, card.id)
  }

  if (!tmdbConfigured) {
    return (
      <div className="vod-empty vod-setup">
        <span className="empty-icon"><Popcorn size={26} /></span>
        <strong>Configura TMDB per film e serie</strong>
        <p>La sezione usa l’API di The Movie Database per catalogo, trame, poster e ricerca. Aggiungi una chiave API gratuita nelle impostazioni.</p>
        <button className="button button--primary" onClick={onOpenSettings}><Settings size={16} />Apri impostazioni</button>
      </div>
    )
  }

  const itemsFor = (row: BrowseRow): VodRowItem[] => row.cards.map((card, index) => ({
    card,
    percent: percentFor(card),
    subtitle: row.subtitles?.[card.id],
    rank: row.key !== 'continue' && index < 10 ? index + 1 : undefined,
  }))

  const gridHeader = (title: string, hint?: string, count?: number) => (
    <header className="vod-results-head">
      <div>
        <h2>{title}</h2>
        {hint && <p className="vod-results-hint"><Sparkles size={13} />{hint}</p>}
        {typeof count === 'number' && <p>{count.toLocaleString('it-IT')} {count === 1 ? 'titolo' : 'titoli'}{mediaType === 'movie' ? ' · film' : ' · serie'}</p>}
      </div>
    </header>
  )

  const gridCards = (cards: MediaCard[], onPick: (card: MediaCard) => void) => (
    <div className="vod-grid">
      {cards.map((card) => (
        <VodCard
          key={`${card.mediaType}-${card.id}`}
          card={card}
          percent={percentFor(card)}
          onSelect={() => onPick(card)}
        />
      ))}
    </div>
  )

  return (
    <div className="vod-browse">
      {!query.trim() && !genre && (
        <VodHero mediaType={mediaType} onOpen={onOpen} onPlay={onResume} />
      )}

      <div className="vod-genres-section">
        <span className="vod-genres-label">Sfoglia per genere</span>
        <div className="vod-genres" role="tablist" aria-label="Generi">
          <button className={genre === null ? 'is-active' : ''} onClick={() => setGenre(null)}>Tutti</button>
          {genres.map((item) => (
            <button key={item.id} className={genre === item.id ? 'is-active' : ''} onClick={() => setGenre(item.id)}>{item.name}</button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="vod-empty">
          <span className="empty-icon"><CircleAlert size={24} /></span>
          <strong>Contenuti non disponibili</strong>
          <p>{error}</p>
          <button className="button button--secondary" onClick={() => setReloadToken((value) => value + 1)}><RefreshCw size={15} />Riprova</button>
        </div>
      ) : loading && !searchResult && !genreState && rows.length === 0 ? (
        <div className="vod-loading"><LoaderCircle className="spin" size={24} /><span>Caricamento catalogo…</span></div>
      ) : searchResult ? (
        <section className="vod-section">
          {gridHeader(searchResult.title, searchResult.hint, searchResult.cards.length)}
          {searchResult.cards.length > 0
            ? gridCards(searchResult.cards, (card) => onOpen(card.mediaType, card.id))
            : (
              <div className="vod-empty">
                <span className="empty-icon"><CircleAlert size={22} /></span>
                <strong>Nessun risultato</strong>
                <p>Prova con un altro termine, un genere (“horror”) o un argomento (“zombie”, “terremoti”, “viaggio nel tempo”).</p>
              </div>
            )}
        </section>
      ) : genreState ? (
        <section className="vod-section">
          {gridHeader(genreState.name, undefined, genreState.cards.length)}
          {genreState.cards.length > 0 ? gridCards(genreState.cards, (card) => onOpen(card.mediaType, card.id)) : null}
          {!genreState.done && genreState.cards.length > 0 && (
            <button className="load-more load-more--center" onClick={loadMoreGenre} disabled={loading}>
              <RefreshCw className={loading ? 'spin' : ''} size={14} />Carica altri titoli
            </button>
          )}
        </section>
      ) : (
        <>
          {rows.slice(0, visibleRows).map((row) => (
            <VodRow
              key={row.key}
              title={row.title}
              items={itemsFor(row)}
              onSelect={(card) => handleSelect(row, card)}
            />
          ))}
          {rows.length > visibleRows && (
            <button className="load-more" onClick={() => setVisibleRows((value) => value + 3)}>
              Mostra altre sezioni <span>{rows.length - visibleRows} rimanenti</span>
            </button>
          )}
          {!loading && rows.length === 0 && !error && (
            <div className="vod-empty">
              <span className="empty-icon"><Popcorn size={24} /></span>
              <strong>Nessun risultato</strong>
              <p>Prova con un altro titolo o scegli un genere diverso.</p>
            </div>
          )}
          {loading && rows.length > 0 && <div className="vod-inline-loading"><LoaderCircle className="spin" size={15} />Aggiornamento…</div>}
        </>
      )}
    </div>
  )
}
