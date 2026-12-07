import { useEffect, useRef, useState } from 'react'
import { Delete, LoaderCircle, RefreshCw, Search as SearchIcon, Sparkles, X } from 'lucide-react'
import type { MediaCard, TmdbGenre } from '../../lib/tmdb'
import { discover, mediaGenres } from '../../lib/tmdb'
import { describeSmartSearch, smartSearch } from '../../lib/search'
import type { MediaType, ProgressMap } from '../../types'
import { progressKey, progressPercent } from '../../lib/progress'
import { TvCard } from '../components/TvCard'

const KEYS = [
  ['A', 'B', 'C', 'D', 'E', 'F'],
  ['G', 'H', 'I', 'J', 'K', 'L'],
  ['M', 'N', 'O', 'P', 'Q', 'R'],
  ['S', 'T', 'U', 'V', 'W', 'X'],
  ['Y', 'Z', '0', '1', '2', '3'],
  ['4', '5', '6', '7', '8', '9'],
]

interface TvSearchProps {
  progress: ProgressMap
  onOpenDetail: (card: MediaCard) => void
}

interface BrowseState {
  name: string
  cards: MediaCard[]
  page: number
  done: boolean
}

export function TvSearch({ progress, onOpenDetail }: TvSearchProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MediaCard[]>([])
  const [hints, setHints] = useState('')
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  const [genres, setGenres] = useState<TmdbGenre[]>([])
  const [browseGenre, setBrowseGenre] = useState<TmdbGenre | null>(null)
  const [browse, setBrowse] = useState<BrowseState | null>(null)
  const [browseLoading, setBrowseLoading] = useState(false)

  useEffect(() => {
    let active = true
    mediaGenres('movie')
      .then((result) => { if (active) setGenres(result.genres || []) })
      .catch(() => { if (active) setGenres([]) })
    return () => { active = false }
  }, [])

  // Ricerca intelligente: titolo + argomento (keyword TMDB) + generi.
  useEffect(() => {
    const trimmed = query.trim()
    setBrowseGenre(null)
    setBrowse(null)
    if (trimmed.length < 2) {
      setResults([])
      setHints('')
      setLoading(false)
      return
    }
    const token = ++seq.current
    setLoading(true)
    const timer = window.setTimeout(() => {
      smartSearch(trimmed)
        .then((result) => {
          if (token !== seq.current) return
          setResults(result.cards)
          setHints(describeSmartSearch(result))
        })
        .catch(() => { if (token === seq.current) { setResults([]); setHints('') } })
        .finally(() => { if (token === seq.current) setLoading(false) })
    }, 400)
    return () => window.clearTimeout(timer)
  }, [query])

  // Navigazione per genere dalla schermata di ricerca.
  useEffect(() => {
    if (!browseGenre) {
      setBrowse(null)
      return
    }
    let active = true
    setBrowse({ name: browseGenre.name, cards: [], page: 1, done: false })
    setBrowseLoading(true)
    discover('movie', browseGenre.id, 1)
      .then((result) => {
        if (!active) return
        setBrowse({
          name: browseGenre.name,
          cards: toCardsOf(result.results || [], 'movie'),
          page: 1,
          done: (result.page || 1) >= (result.total_pages || 1),
        })
      })
      .catch(() => { if (active) setBrowse({ name: browseGenre.name, cards: [], page: 1, done: true }) })
      .finally(() => { if (active) setBrowseLoading(false) })
    return () => { active = false }
  }, [browseGenre])

  const loadMore = () => {
    if (!browse || browse.done || browseLoading || !browseGenre) return
    const nextPage = browse.page + 1
    setBrowseLoading(true)
    discover('movie', browseGenre.id, nextPage)
      .then((result) => {
        const cards = toCardsOf(result.results || [], 'movie')
        setBrowse((state) => state
          ? { name: state.name, cards: [...state.cards, ...cards], page: nextPage, done: (result.page || nextPage) >= (result.total_pages || 1) }
          : state)
      })
      .catch(() => {})
      .finally(() => setBrowseLoading(false))
  }

  const press = (char: string) => setQuery((value) => (value + char).slice(0, 40))
  const backspace = () => setQuery((value) => value.slice(0, -1))
  const clear = () => setQuery('')

  const emptyQuery = query.trim().length < 2

  return (
    <div className="ntv-search" data-focus-page>
      <div className="ntv-search-left">
        <div className="ntv-search-field">
          <SearchIcon size={22} />
          <span className="ntv-search-value">{query || <em>Cerca film e serie…</em>}</span>
          <span className="ntv-search-caret" />
        </div>
        <p className="ntv-search-note">Trova titoli, generi e argomenti: “zombie”, “terremoti”, “viaggio nel tempo”…</p>
        <div className="tv-keyboard">
          {KEYS.map((rowKeys, rowIndex) => (
            <div className="tv-keyboard-row" data-focus-row key={rowIndex}>
              {rowKeys.map((char) => (
                <button
                  key={char}
                  type="button"
                  className="tv-key"
                  data-focusable
                  data-focus-initial={rowIndex === 0 && char === 'A' ? '' : undefined}
                  onClick={() => press(char)}
                >
                  {char}
                </button>
              ))}
            </div>
          ))}
          <div className="tv-keyboard-row" data-focus-row>
            <button type="button" className="tv-key tv-key--wide" data-focusable onClick={() => press(' ')}>Spazio</button>
            <button type="button" className="tv-key" data-focusable onClick={backspace} aria-label="Cancella"><Delete size={18} /></button>
            <button type="button" className="tv-key" data-focusable onClick={clear} aria-label="Svuota"><X size={18} /></button>
          </div>
        </div>
      </div>

      <div className="ntv-search-right">
        {browseGenre && browse ? (
          <>
            <h2 className="tvrow-title tvrow-title--tight">
              {browse.name}
              {browse.cards.length > 0 && <span className="tvrow-count">{browse.cards.length} titoli</span>}
            </h2>
            {browse.cards.length > 0 ? (
              <div className="tv-grid">
                {browse.cards.map((card) => (
                  <TvCard
                    key={`${card.mediaType}-${card.id}`}
                    card={card}
                    progress={progressPercent(progress[progressKey(card.mediaType, card.id)])}
                    onSelect={() => onOpenDetail(card)}
                  />
                ))}
              </div>
            ) : (
              <div className="ntv-search-status"><LoaderCircle className="spin" size={20} /></div>
            )}
            {!browse.done && browse.cards.length > 0 && (
              <button type="button" className="tvbtn tvbtn--more" data-focusable onClick={loadMore} disabled={browseLoading}>
                <RefreshCw className={browseLoading ? 'spin' : ''} size={16} />{browseLoading ? 'Carico…' : 'Carica altri titoli'}
              </button>
            )}
          </>
        ) : emptyQuery ? (
          <>
            <div className="ntv-search-status">Digita almeno due lettere, oppure scegli un genere.</div>
            <div className="tv-genre-chips" data-focus-row data-focus-scroller>
              {genres.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="tv-genre"
                  data-focusable
                  onClick={() => setBrowseGenre(item)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </>
        ) : loading ? (
          <div className="ntv-search-status"><LoaderCircle className="spin" size={22} />Cerco…</div>
        ) : results.length === 0 ? (
          <div className="ntv-search-status">Nessun risultato per “{query.trim()}”.</div>
        ) : (
          <>
            {hints && <p className="ntv-search-hint"><Sparkles size={13} />{hints}</p>}
            <div className="tv-grid">
              {results.map((card) => (
                <TvCard
                  key={`${card.mediaType}-${card.id}`}
                  card={card}
                  progress={progressPercent(progress[progressKey(card.mediaType, card.id)])}
                  onSelect={() => onOpenDetail(card)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function toCardsOf(items: Array<{ id: number; title?: string; name?: string; release_date?: string; first_air_date?: string; vote_average?: number; poster_path?: string | null; backdrop_path?: string | null; overview?: string | null }>, mediaType: MediaType): MediaCard[] {
  return items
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
}
