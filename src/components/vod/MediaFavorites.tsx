import { Star } from 'lucide-react'
import type { MediaFavorite, MediaType } from '../../types'
import { VodGrid } from './VodGrid'

interface MediaFavoritesProps {
  favorites: MediaFavorite[]
  onOpen: (mediaType: MediaType, id: number) => void
  onBrowse: () => void
}

export function MediaFavorites({ favorites, onOpen, onBrowse }: MediaFavoritesProps) {
  return (
    <div className="vod-view">
      <div className="vod-view-heading">
        <h2>Preferiti</h2>
        <p>Film e serie salvati nel tuo account.</p>
      </div>
      <VodGrid
        items={favorites.map((item) => ({
          card: {
            mediaType: item.mediaType,
            id: item.id,
            title: item.title,
            poster: item.poster,
            year: item.year,
          },
        }))}
        onSelect={(card) => onOpen(card.mediaType, card.id)}
        emptyIcon={<Star size={26} />}
        emptyTitle="Nessun preferito"
        emptyText="Apri un film o una serie e premi la stella per ritrovarlo qui."
        actionLabel="Sfoglia il catalogo"
        onAction={onBrowse}
      />
    </div>
  )
}
