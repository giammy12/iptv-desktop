import type { ReactNode } from 'react'
import type { MediaCard } from '../../lib/tmdb'
import { VodCard } from './VodCard'

export interface VodGridItem {
  card: MediaCard
  percent?: number
  subtitle?: string
  badge?: string
}

interface VodGridProps {
  items: VodGridItem[]
  onSelect: (card: MediaCard) => void
  emptyIcon: ReactNode
  emptyTitle: string
  emptyText: string
  actionLabel?: string
  onAction?: () => void
}

export function VodGrid({ items, onSelect, emptyIcon, emptyTitle, emptyText, actionLabel, onAction }: VodGridProps) {
  if (items.length === 0) {
    return (
      <div className="vod-empty">
        <span className="empty-icon">{emptyIcon}</span>
        <strong>{emptyTitle}</strong>
        <p>{emptyText}</p>
        {actionLabel && onAction && <button className="button button--primary" onClick={onAction}>{actionLabel}</button>}
      </div>
    )
  }
  return (
    <div className="vod-grid">
      {items.map(({ card, percent, subtitle, badge }) => (
        <VodCard
          key={`${card.mediaType}-${card.id}`}
          card={card}
          percent={percent}
          subtitle={subtitle}
          badge={badge}
          onSelect={() => onSelect(card)}
        />
      ))}
    </div>
  )
}
