import type { MediaType } from '../types'
import {
  discover,
  mediaGenres,
  mediaList,
  tmdb,
  toCards,
  type MediaCard,
  type TmdbListResponse,
} from '../lib/tmdb'

export interface Shelf {
  id: string
  title: string
  load: () => Promise<MediaCard[]>
}

function trending(mediaType: MediaType): Promise<TmdbListResponse> {
  return tmdb<TmdbListResponse>(`/trending/${mediaType}/week`, { page: 1 })
}

/** Righe principali di una sezione (Film o Serie), stile Netflix. */
export async function sectionShelves(mediaType: MediaType): Promise<Shelf[]> {
  const base: Shelf[] = [
    {
      id: 'trending',
      title: mediaType === 'movie' ? 'Di tendenza questa settimana' : 'Serie di tendenza',
      load: async () => toCards((await trending(mediaType)).results, mediaType),
    },
    {
      id: 'popular',
      title: mediaType === 'movie' ? 'Film popolari' : 'Serie popolari',
      load: async () => toCards((await mediaList(mediaType, 'popular')).results, mediaType),
    },
    {
      id: mediaType === 'movie' ? 'now_playing' : 'on_the_air',
      title: mediaType === 'movie' ? 'Al cinema ora' : 'In onda ora',
      load: async () =>
        toCards((await mediaList(mediaType, mediaType === 'movie' ? 'now_playing' : 'on_the_air')).results, mediaType),
    },
    {
      id: 'top_rated',
      title: mediaType === 'movie' ? 'I più votati di sempre' : 'Le più acclamate',
      load: async () => toCards((await mediaList(mediaType, 'top_rated')).results, mediaType),
    },
  ]

  // Aggiunge alcune righe per genere (le più riconoscibili).
  const preferredGenres = mediaType === 'movie'
    ? ['Azione', 'Commedia', 'Fantascienza', 'Animazione', 'Horror', 'Thriller']
    : ['Dramma', 'Commedia', 'Sci-Fi & Fantasy', 'Animazione', 'Crime', 'Mistero']

  try {
    const { genres } = await mediaGenres(mediaType)
    const byName = new Map((genres || []).map((genre) => [genre.name.toLowerCase(), genre]))
    for (const name of preferredGenres) {
      const genre = byName.get(name.toLowerCase())
      if (!genre) continue
      base.push({
        id: `genre-${genre.id}`,
        title: genre.name,
        load: async () => toCards((await discover(mediaType, genre.id)).results, mediaType),
      })
    }
  } catch {
    // Senza generi si mostrano comunque le righe principali.
  }

  return base
}

/** Hero: il contenuto in evidenza (primo di tendenza con backdrop). */
export async function heroCandidates(mediaType: MediaType): Promise<MediaCard[]> {
  const cards = toCards((await trending(mediaType)).results, mediaType)
  return cards.filter((card) => card.backdrop && card.overview).slice(0, 6)
}
