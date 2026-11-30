import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  CircleAlert,
  Clock3,
  ExternalLink,
  LoaderCircle,
  Play,
  Star,
  Youtube,
} from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import {
  backdropUrl,
  bestTrailer,
  formatRuntime,
  mediaTitle,
  mediaYear,
  movieDetails,
  posterUrl,
  seasonDetails,
  toCards,
  tvDetails,
  type TmdbDetails,
  type TmdbEpisode,
  type TmdbSeason,
} from '../../lib/tmdb'
import { progressKey, progressPercent, seriesResume } from '../../lib/progress'
import { VodRow } from './VodRow'

interface VodDetailProps {
  mediaType: MediaType
  id: number
  progress: ProgressMap
  favorite: boolean
  onToggleFavorite: (media: { mediaType: MediaType; id: number; title: string; poster?: string; year?: string }) => void
  onBack: () => void
  onOpen: (mediaType: MediaType, id: number) => void
  onPlay: (mediaType: MediaType, id: number, season?: number, episode?: number) => void
}

export function VodDetail({ mediaType, id, progress, favorite, onToggleFavorite, onBack, onOpen, onPlay }: VodDetailProps) {
  const [details, setDetails] = useState<TmdbDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [season, setSeason] = useState(1)
  const [episodes, setEpisodes] = useState<TmdbEpisode[]>([])
  const [episodesLoading, setEpisodesLoading] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setDetails(null)
    setEpisodes([])
    const request = mediaType === 'movie' ? movieDetails(id) : tvDetails(id)
    request
      .then((result) => {
        if (!active) return
        setDetails(result)
        if (mediaType === 'tv') {
          const resume = seriesResume(progress, id)
          const seasons = (result.seasons || []).filter((item) => item.season_number > 0)
          const initial = resume?.season || seasons[0]?.season_number || 1
          setSeason(initial)
        }
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Dettagli non disponibili') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, mediaType])

  useEffect(() => {
    if (mediaType !== 'tv') return
    let active = true
    setEpisodesLoading(true)
    seasonDetails(id, season)
      .then((result) => { if (active) setEpisodes(result.episodes || []) })
      .catch(() => { if (active) setEpisodes([]) })
      .finally(() => { if (active) setEpisodesLoading(false) })
    return () => { active = false }
  }, [id, mediaType, season])

  const back = (
    <button className="vod-back" onClick={onBack}><ArrowLeft size={16} />Indietro</button>
  )

  if (loading) {
    return <div className="vod-page">{back}<div className="vod-loading"><LoaderCircle className="spin" size={26} /><span>Caricamento dettagli…</span></div></div>
  }

  if (error || !details) {
    return (
      <div className="vod-page">
        {back}
        <div className="vod-empty">
          <span className="empty-icon"><CircleAlert size={24} /></span>
          <strong>Dettagli non disponibili</strong>
          <p>{error || 'Contenuto non trovato'}</p>
        </div>
      </div>
    )
  }

  const title = mediaTitle(details)
  const year = mediaYear(details)
  const seasons: TmdbSeason[] = (details.seasons || []).filter((item) => item.season_number > 0)
  const resume = mediaType === 'tv' ? seriesResume(progress, id) : undefined
  const movieProgress = progress[progressKey('movie', id)]
  const resumeLabel = mediaType === 'tv' && resume
    ? `Riprendi S${resume.season} · E${resume.episode}`
    : mediaType === 'movie' && progressPercent(movieProgress) > 0 && progressPercent(movieProgress) < 98
      ? 'Riprendi il film'
      : mediaType === 'tv'
        ? `Guarda S${seasons[0]?.season_number || 1} · E1`
        : 'Guarda il film'
  const runtime = mediaType === 'movie' ? formatRuntime(details.runtime) : formatRuntime(details.episode_run_time?.[0])
  const genres = (details.genres || []).map((item) => item.name)
  const cast = (details.credits?.cast || []).slice(0, 8)
  const trailer = bestTrailer(details)
  const recommendations = toCards(details.recommendations?.results, mediaType)

  const playDefault = () => {
    if (mediaType === 'tv') {
      if (resume) onPlay('tv', id, resume.season, resume.episode)
      else onPlay('tv', id, seasons[0]?.season_number || 1, 1)
      return
    }
    onPlay('movie', id)
  }

  return (
    <div className="vod-page vod-detail">
      <div
        className="vod-detail-hero"
        style={{ backgroundImage: details.backdrop_path ? `url(${backdropUrl(details.backdrop_path)})` : undefined }}
      >
        <div className="vod-detail-hero-inner">
          {back}
          <div className="vod-detail-main">
            <div className="vod-detail-poster">
              {details.poster_path
                ? <img src={posterUrl(details.poster_path, 'w500')} alt={title} />
                : <span>{title.slice(0, 2).toUpperCase()}</span>}
            </div>
            <div className="vod-detail-copy">
              <span className="eyebrow">{mediaType === 'tv' ? 'SERIE TV' : 'FILM'}</span>
              <h1>{title}</h1>
              {details.tagline && <p className="vod-tagline">“{details.tagline}”</p>}
              <div className="vod-meta">
                {year && <span><CalendarDays size={13} />{year}</span>}
                {runtime && <span><Clock3 size={13} />{runtime}</span>}
                {typeof details.vote_average === 'number' && details.vote_average > 0 && (
                  <span className="vod-rating"><Star size={13} fill="currentColor" />{details.vote_average.toFixed(1)}</span>
                )}
                {mediaType === 'tv' && details.number_of_seasons && (
                  <span>{details.number_of_seasons} {details.number_of_seasons === 1 ? 'stagione' : 'stagioni'}</span>
                )}
                {genres.length > 0 && <span>{genres.join(' · ')}</span>}
              </div>
              <p className="vod-overview">{details.overview || 'Nessuna trama disponibile in italiano.'}</p>
              <div className="vod-actions">
                <button className="button button--primary" onClick={playDefault}><Play size={16} fill="currentColor" />{resumeLabel}</button>
                <button className={`button button--secondary ${favorite ? 'is-favorite' : ''}`} onClick={() => onToggleFavorite({ mediaType, id, title, poster: posterUrl(details.poster_path), year })}>
                  <Star size={16} fill={favorite ? 'currentColor' : 'none'} />{favorite ? 'Nei preferiti' : 'Preferiti'}
                </button>
                {trailer && (
                  <button className="button button--secondary" onClick={() => void window.iptv.openExternal(`https://www.youtube.com/watch?v=${trailer}`)}>
                    <Youtube size={16} />Trailer
                  </button>
                )}
                <button className="button button--ghost" onClick={() => void window.iptv.openExternal(`https://www.themoviedb.org/${mediaType}/${id}`)}>
                  <ExternalLink size={15} />TMDB
                </button>
              </div>
              {cast.length > 0 && (
                <p className="vod-cast"><strong>Cast:</strong> {cast.map((person) => person.name).join(', ')}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {mediaType === 'tv' && (
        <section className="vod-section">
          <header className="vod-section-heading">
            <h2>Episodi</h2>
            <select aria-label="Stagione" value={season} onChange={(event) => setSeason(Number(event.target.value))}>
              {seasons.map((item) => (
                <option key={item.season_number} value={item.season_number}>
                  {item.name || `Stagione ${item.season_number}`} ({item.episode_count ?? '?'})
                </option>
              ))}
            </select>
          </header>
          {episodesLoading ? (
            <div className="vod-inline-loading"><LoaderCircle className="spin" size={15} />Caricamento episodi…</div>
          ) : episodes.length === 0 ? (
            <p className="vod-muted">Nessun episodio disponibile per questa stagione.</p>
          ) : (
            <div className="vod-episodes">
              {episodes.map((episode) => {
                const entry = progress[progressKey('tv', id, episode.season_number, episode.episode_number)]
                const percent = progressPercent(entry)
                return (
                  <button
                    className={`vod-episode ${percent > 0 ? 'has-progress' : ''}`}
                    key={episode.id}
                    onClick={() => onPlay('tv', id, episode.season_number, episode.episode_number)}
                  >
                    <span className="vod-episode-number">E{String(episode.episode_number).padStart(2, '0')}</span>
                    <span className="vod-episode-copy">
                      <strong>{episode.name || `Episodio ${episode.episode_number}`}</strong>
                      <small>
                        {[formatRuntime(episode.runtime), episode.air_date].filter(Boolean).join(' · ') || 'Durata non disponibile'}
                      </small>
                      {episode.overview && <em>{episode.overview}</em>}
                      {percent > 0 && <span className="vod-episode-progress"><span style={{ width: `${percent}%` }} /></span>}
                    </span>
                    <span className="vod-episode-play"><Play size={15} fill="currentColor" /></span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}

      {recommendations.length > 0 && (
        <section className="vod-section">
          <VodRow title="Ti potrebbe piacere" items={recommendations.map((card) => ({ card }))} onSelect={(card) => onOpen(card.mediaType, card.id)} />
        </section>
      )}
    </div>
  )
}
