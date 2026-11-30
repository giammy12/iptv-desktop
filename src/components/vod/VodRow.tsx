import { ChevronRight } from 'lucide-react'
import type { MediaCard } from '../../lib/tmdb'
import { VodCard } from './VodCard'

export interface VodRowItem {
  card: MediaCard
  percent?: number
  subtitle?: string
  rank?: number
}

interface VodRowProps {
  title: string
  items: VodRowItem[]
  onSelect: (card: MediaCard) => void
  actionLabel?: string
  onAction?: () => void
}

export function VodRow({ title, items, onSelect, actionLabel, onAction }: VodRowProps) {
  if (items.length === 0) return null
  return (
    <section className="vod-row">
      <header className="vod-row-heading">
        <h2>{title}</h2>
        {actionLabel && onAction && (
          <button onClick={onAction}>{actionLabel}<ChevronRight size={14} /></button>
        )}
      </header>
      <div className="vod-row-scroller">
        {items.map(({ card, percent, subtitle, rank }) => (
          <VodCard
            key={`${card.mediaType}-${card.id}`}
            card={card}
            percent={percent}
            subtitle={subtitle}
            rank={rank}
            onSelect={() => onSelect(card)}
          />
        ))}
      </div>
    </section>
  )
}
