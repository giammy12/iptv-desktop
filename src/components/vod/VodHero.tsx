import { useEffect, useState } from 'react'
import { Info, Play, Star } from 'lucide-react'
import type { MediaType } from '../../types'
import { backdropUrl, mediaList, mediaTitle, mediaYear, posterUrl, type TmdbMedia } from '../../lib/tmdb'

interface VodHeroProps {
  mediaType: MediaType
  onOpen: (mediaType: MediaType, id: number) => void
  onPlay: (mediaType: MediaType, id: number, season?: number, episode?: number) => void
}

export function VodHero({ mediaType, onOpen, onPlay }: VodHeroProps) {
  const [item, setItem] = useState<TmdbMedia | null>(null)

  useEffect(() => {
    let active = true
    mediaList(mediaType, 'popular')
      .then((result) => {
        if (!active) return
        const candidates = (result.results || []).filter((entry) => entry.backdrop_path)
        setItem(candidates[0] || null)
      })
      .catch(() => { if (active) setItem(null) })
    return () => { active = false }
  }, [mediaType])

  if (!item?.backdrop_path) return null
  const title = mediaTitle(item)
  const year = mediaYear(item)
  const rating = typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average.toFixed(1) : null

  return (
    <section className="vod-hero" style={{ backgroundImage: `url(${backdropUrl(item.backdrop_path)})` }}>
      <div className="vod-hero-shade" />
      <div className="vod-hero-content">
        <span className="vod-hero-kicker">{mediaType === 'movie' ? 'IN EVIDENZA · FILM' : 'IN EVIDENZA · SERIE'}</span>
        <h1>{title}</h1>
        <div className="vod-hero-meta">
          {rating && <span className="vod-hero-rating"><Star size={16} fill="currentColor" />{rating}</span>}
          {year && <span>{year}</span>}
          <span>{mediaType === 'movie' ? 'Film' : 'Serie TV'}</span>
          {item.original_language && <span className="vod-hero-lang">{item.original_language.toUpperCase()}</span>}
        </div>
        {item.overview && <p>{item.overview}</p>}
        <div className="vod-hero-actions">
          <button className="button button--primary" onClick={() => mediaType === 'movie' ? onPlay('movie', item.id) : onOpen('tv', item.id)}>
            <Play size={18} fill="currentColor" />{mediaType === 'movie' ? 'Guarda ora' : 'Apri serie'}
          </button>
          <button className="button button--secondary" onClick={() => onOpen(mediaType, item.id)}>
            <Info size={17} />Dettagli
          </button>
        </div>
      </div>
      {item.poster_path && <img className="vod-hero-poster" src={posterUrl(item.poster_path, 'w500')} alt="" />}
    </section>
  )
}
