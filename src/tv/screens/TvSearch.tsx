import { useEffect, useRef, useState } from 'react'
import { Delete, LoaderCircle, Search as SearchIcon, X } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'
import { searchMulti, toCards } from '../../lib/tmdb'
import type { ProgressMap } from '../../types'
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

export function TvSearch({ progress, onOpenDetail }: TvSearchProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MediaCard[]>([])
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setResults([])
      setLoading(false)
      return
    }
    const token = ++seq.current
    setLoading(true)
    const timer = window.setTimeout(() => {
      searchMulti(trimmed)
        .then((response) => {
          if (token !== seq.current) return
          const cards = toCards((response.results || []).filter((item) => item.media_type !== 'person'))
          setResults(cards)
        })
        .catch(() => { if (token === seq.current) setResults([]) })
        .finally(() => { if (token === seq.current) setLoading(false) })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [query])

  const press = (char: string) => setQuery((value) => (value + char).slice(0, 40))
  const backspace = () => setQuery((value) => value.slice(0, -1))
  const clear = () => setQuery('')

  return (
    <div className="ntv-search" data-focus-page>
      <div className="ntv-search-left">
        <div className="ntv-search-field">
          <SearchIcon size={22} />
          <span className="ntv-search-value">{query || <em>Cerca film e serie…</em>}</span>
          <span className="ntv-search-caret" />
        </div>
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
        {loading && <div className="ntv-search-status"><LoaderCircle className="spin" size={22} />Cerco…</div>}
        {!loading && query.trim().length >= 2 && results.length === 0 && (
          <div className="ntv-search-status">Nessun risultato per “{query.trim()}”.</div>
        )}
        {!loading && query.trim().length < 2 && (
          <div className="ntv-search-status">Digita almeno due lettere per cercare.</div>
        )}
        {results.length > 0 && (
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
        )}
      </div>
    </div>
  )
}
