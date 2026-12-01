import { Play, Star } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'
import { initials } from '../../lib/format'

interface VodCardProps {
  card: MediaCard
  percent?: number
  subtitle?: string
  badge?: string
  rank?: number
  onSelect: () => void
}

export function VodCard({ card, percent = 0, subtitle, badge, rank, onSelect }: VodCardProps) {
  return (
    <button className={`vod-card ${card.backdrop ? 'has-backdrop' : ''}`} onClick={onSelect} title={card.title}>
      {rank && <span className="vod-card-rank">{rank}</span>}
      <span className="vod-card-poster">
        {card.poster
          ? <img className="vod-card-image" src={card.poster} alt="" loading="lazy" referrerPolicy="no-referrer" />
          : <span className="vod-card-fallback">{initials(card.title)}</span>}
        {card.backdrop && <img className="vod-card-backdrop" src={card.backdrop} alt="" loading="lazy" referrerPolicy="no-referrer" />}
        {percent > 0 && <span className="vod-card-progress"><span style={{ width: `${percent}%` }} /></span>}
        {badge && <span className="vod-card-watch">{badge}</span>}
        <span className="vod-card-play"><Play size={18} fill="currentColor" /></span>
      </span>
      <span className="vod-card-copy">
        <strong>{card.title}</strong>
        <small>
          {subtitle || [card.year, card.mediaType === 'tv' ? 'Serie' : 'Film'].filter(Boolean).join(' · ')}
        </small>
      </span>
      {typeof card.rating === 'number' && (
        <span className="vod-card-rating"><Star size={11} fill="currentColor" />{card.rating.toFixed(1)}</span>
      )}
    </button>
  )
}
