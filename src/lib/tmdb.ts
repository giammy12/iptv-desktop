import type { MediaType } from '../types'

export interface TmdbMedia {
  id: number
  media_type?: MediaType | 'person'
  title?: string
  name?: string
  overview?: string
  poster_path?: string | null
  backdrop_path?: string | null
  vote_average?: number
  vote_count?: number
  release_date?: string
  first_air_date?: string
  genre_ids?: number[]
  popularity?: number
  original_language?: string
}

export interface TmdbGenre {
  id: number
  name: string
}

export interface TmdbCast {
  id: number
  name: string
  character?: string
  profile_path?: string | null
}

export interface TmdbVideo {
  key: string
  name?: string
  site?: string
  type?: string
  official?: boolean
}

export interface TmdbSeason {
  id: number
  season_number: number
  name?: string
  episode_count?: number
  poster_path?: string | null
  air_date?: string | null
  overview?: string
}

export interface TmdbEpisode {
  id: number
  episode_number: number
  season_number: number
  name?: string
  overview?: string
  runtime?: number | null
  still_path?: string | null
  air_date?: string | null
  vote_average?: number
}

export interface TmdbDetails extends TmdbMedia {
  runtime?: number | null
  episode_run_time?: number[]
  genres?: TmdbGenre[]
  tagline?: string
  status?: string
  number_of_seasons?: number
  number_of_episodes?: number
  seasons?: TmdbSeason[]
  credits?: { cast?: TmdbCast[] }
  videos?: { results?: TmdbVideo[] }
  recommendations?: { results?: TmdbMedia[] }
}

export interface TmdbSeasonDetails {
  name?: string
  overview?: string
  episodes?: TmdbEpisode[]
}

export interface TmdbListResponse {
  page?: number
  total_pages?: number
  results?: TmdbMedia[]
}

export interface MediaCard {
  id: number
  mediaType: MediaType
  title: string
  year?: string
  rating?: number
  poster?: string
  backdrop?: string
  overview?: string
}

export const IMAGE_BASE = 'https://image.tmdb.org/t/p'

const cache = new Map<string, unknown>()

export function posterUrl(path?: string | null, size = 'w342'): string | undefined {
  return path ? `${IMAGE_BASE}/${size}${path}` : undefined
}

export function backdropUrl(path?: string | null, size = 'w1280'): string | undefined {
  return path ? `${IMAGE_BASE}/${size}${path}` : undefined
}

export function profileUrl(path?: string | null): string | undefined {
  return path ? `${IMAGE_BASE}/w185${path}` : undefined
}

export function mediaTitle(item: TmdbMedia): string {
  return item.title || item.name || 'Senza titolo'
}

export function mediaYear(item: TmdbMedia): string | undefined {
  const date = item.release_date || item.first_air_date
  return date ? date.slice(0, 4) : undefined
}

export function mediaTypeOf(item: TmdbMedia): MediaType | undefined {
  if (item.media_type === 'movie' || item.media_type === 'tv') return item.media_type
  if (item.title) return 'movie'
  if (item.name) return 'tv'
  return undefined
}

export async function tmdb<T>(endpoint: string, params?: Record<string, string | number>): Promise<T> {
  const key = JSON.stringify([endpoint, params || {}])
  if (cache.has(key)) return cache.get(key) as T
  const result = await window.iptv.tmdbRequest(endpoint, params)
  if (!result.ok) throw new Error(result.error)
  cache.set(key, result.data)
  if (cache.size > 300) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
  return result.data as T
}

export function searchMulti(query: string): Promise<TmdbListResponse> {
  return tmdb<TmdbListResponse>('/search/multi', { query, include_adult: 'false', page: 1 })
}

export function movieDetails(id: number): Promise<TmdbDetails> {
  return tmdb<TmdbDetails>(`/movie/${id}`, { append_to_response: 'credits,videos,recommendations' })
}

export function tvDetails(id: number): Promise<TmdbDetails> {
  return tmdb<TmdbDetails>(`/tv/${id}`, { append_to_response: 'credits,videos,recommendations' })
}

export function seasonDetails(id: number, season: number): Promise<TmdbSeasonDetails> {
  return tmdb<TmdbSeasonDetails>(`/tv/${id}/season/${season}`)
}

export function mediaList(mediaType: MediaType, category: 'popular' | 'top_rated' | 'now_playing' | 'on_the_air'): Promise<TmdbListResponse> {
  const params: Record<string, string | number> = { page: 1 }
  if (mediaType === 'movie' && category === 'now_playing') params.region = 'IT'
  return tmdb<TmdbListResponse>(`/${mediaType}/${category}`, params)
}

export function discover(mediaType: MediaType, genreId: number, page = 1): Promise<TmdbListResponse> {
  return tmdb<TmdbListResponse>(`/discover/${mediaType}`, {
    with_genres: genreId,
    sort_by: 'popularity.desc',
    include_adult: 'false',
    page,
  })
}

export function mediaGenres(mediaType: MediaType): Promise<{ genres?: TmdbGenre[] }> {
  return tmdb<{ genres?: TmdbGenre[] }>(`/genre/${mediaType}/list`)
}

export function bestTrailer(details: TmdbDetails): string | undefined {
  const videos = (details.videos?.results || []).filter((video) => video.site === 'YouTube' && video.key)
  const trailer = videos.find((video) => video.type === 'Trailer') || videos.find((video) => video.type === 'Teaser') || videos[0]
  return trailer?.key
}

export function toCard(item: TmdbMedia, fallbackType?: MediaType): MediaCard | undefined {
  const mediaType = mediaTypeOf(item) || fallbackType
  if (!mediaType || !item.id) return undefined
  return {
    id: item.id,
    mediaType,
    title: mediaTitle(item),
    year: mediaYear(item),
    rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average : undefined,
    poster: posterUrl(item.poster_path),
    backdrop: backdropUrl(item.backdrop_path, 'w780'),
    overview: item.overview || undefined,
  }
}

export function toCards(items: TmdbMedia[] | undefined, fallbackType?: MediaType): MediaCard[] {
  const seen = new Set<number>()
  const cards: MediaCard[] = []
  for (const item of items || []) {
    const card = toCard(item, fallbackType)
    if (!card || seen.has(card.id)) continue
    seen.add(card.id)
    cards.push(card)
  }
  return cards
}

export function formatRuntime(minutes?: number | null): string | undefined {
  if (!minutes || minutes <= 0) return undefined
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}
