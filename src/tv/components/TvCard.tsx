import { Play, Star } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'

interface TvCardProps {
  card: MediaCard
  progress?: number
  initial?: boolean
  onSelect: () => void
}

export function TvCard({ card, progress = 0, initial = false, onSelect }: TvCardProps) {
  return (
    <button
      type="button"
      className="tvcard"
      data-focusable
      data-focus-initial={initial ? '' : undefined}
      onClick={onSelect}
    >
      <div className="tvcard-poster">
        {card.poster ? (
          <img src={card.poster} alt="" loading="lazy" draggable={false} />
        ) : (
          <span className="tvcard-fallback">{card.title.slice(0, 2).toUpperCase()}</span>
        )}
        <span className="tvcard-overlay">
          <span className="tvcard-play"><Play size={22} fill="currentColor" /></span>
        </span>
        {card.rating ? (
          <span className="tvcard-rating"><Star size={11} fill="currentColor" />{card.rating.toFixed(1)}</span>
        ) : null}
        {progress > 0 && (
          <span className="tvcard-progress"><span style={{ width: `${Math.min(100, progress)}%` }} /></span>
        )}
      </div>
      <span className="tvcard-title">{card.title}</span>
      {card.year && <span className="tvcard-year">{card.year}</span>}
    </button>
  )
}
