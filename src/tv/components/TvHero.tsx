import { useEffect, useState } from 'react'
import { Info, Play, Plus, Check } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'

interface TvHeroProps {
  items: MediaCard[]
  inMyList: (card: MediaCard) => boolean
  onPlay: (card: MediaCard) => void
  onInfo: (card: MediaCard) => void
  onToggleList: (card: MediaCard) => void
}

export function TvHero({ items, inMyList, onPlay, onInfo, onToggleList }: TvHeroProps) {
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (items.length <= 1) return
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % items.length), 9000)
    return () => window.clearInterval(timer)
  }, [items.length])

  if (items.length === 0) return null
  const hero = items[Math.min(index, items.length - 1)]
  const saved = inMyList(hero)

  return (
    <header className="tvhero" style={{ backgroundImage: hero.backdrop ? `url(${hero.backdrop})` : undefined }}>
      <div className="tvhero-scrim" />
      <div className="tvhero-content">
        <span className="tvhero-kicker">{hero.mediaType === 'tv' ? 'SERIE TV' : 'FILM'}{hero.year ? ` · ${hero.year}` : ''}</span>
        <h1 className="tvhero-title">{hero.title}</h1>
        {hero.overview && <p className="tvhero-overview">{hero.overview}</p>}
        <div className="tvhero-actions">
          <button type="button" className="tvbtn tvbtn--primary" data-focusable data-focus-initial onClick={() => onPlay(hero)}>
            <Play size={20} fill="currentColor" />Riproduci
          </button>
          <button type="button" className="tvbtn" data-focusable onClick={() => onInfo(hero)}>
            <Info size={20} />Dettagli
          </button>
          <button type="button" className="tvbtn tvbtn--icon" data-focusable aria-label="La mia lista" onClick={() => onToggleList(hero)}>
            {saved ? <Check size={20} /> : <Plus size={20} />}
          </button>
        </div>
      </div>
      {items.length > 1 && (
        <div className="tvhero-dots">
          {items.map((item, dot) => (
            <span key={item.id} className={dot === index ? 'is-on' : ''} />
          ))}
        </div>
      )}
    </header>
  )
}
