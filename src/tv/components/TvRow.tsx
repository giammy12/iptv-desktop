import { useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'
import type { ProgressMap } from '../../types'
import { progressKey, progressPercent } from '../../lib/progress'
import { TvCard } from './TvCard'
import type { Shelf } from '../catalog'

interface TvRowProps {
  shelf: Shelf
  progress: ProgressMap
  firstInitial?: boolean
  onSelect: (card: MediaCard) => void
}

/** Riga stile Netflix: carica il proprio contenuto quando entra nel viewport. */
export function TvRow({ shelf, progress, firstInitial = false, onSelect }: TvRowProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [cards, setCards] = useState<MediaCard[] | null>(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '600px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || cards !== null) return
    let active = true
    shelf
      .load()
      .then((result) => { if (active) setCards(result) })
      .catch(() => { if (active) { setCards([]); setFailed(true) } })
    return () => { active = false }
  }, [visible, cards, shelf])

  // Riga vuota caricata senza errori: non occupare spazio.
  if (cards !== null && cards.length === 0 && !failed) return <div ref={ref} />

  return (
    <section className="tvrow" ref={ref}>
      <h2 className="tvrow-title">{shelf.title}</h2>
      <div className="tvrow-track" data-focus-row data-focus-scroller>
        {cards === null ? (
          <div className="tvrow-loading"><LoaderCircle className="spin" size={20} /></div>
        ) : failed ? (
          <div className="tvrow-empty">Contenuto non disponibile.</div>
        ) : (
          cards.map((card, index) => (
            <TvCard
              key={`${card.mediaType}-${card.id}`}
              card={card}
              initial={firstInitial && index === 0}
              progress={progressPercent(progress[progressKey(card.mediaType, card.id)])}
              onSelect={() => onSelect(card)}
            />
          ))
        )}
      </div>
    </section>
  )
}
