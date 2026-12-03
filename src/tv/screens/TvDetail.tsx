import { useEffect, useState } from 'react'
import { Check, Clock3, LoaderCircle, Play, Plus, Star } from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import {
  backdropUrl,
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
  type MediaCard,
} from '../../lib/tmdb'
import { episodeProgress, progressKey, progressPercent, seriesResume } from '../../lib/progress'
import { TvRow } from '../components/TvRow'

interface TvDetailProps {
  mediaType: MediaType
  id: number
  progress: ProgressMap
  favorite: boolean
  onToggleFavorite: (media: { mediaType: MediaType; id: number; title: string; poster?: string; year?: string }) => void
  onPlay: (mediaType: MediaType, id: number, season?: number, episode?: number) => void
  onOpenDetail: (card: MediaCard) => void
}

export function TvDetail({ mediaType, id, progress, favorite, onToggleFavorite, onPlay, onOpenDetail }: TvDetailProps) {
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
          setSeason(resume?.season || seasons[0]?.season_number || 1)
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

  if (loading) {
    return <div className="tv-screen-loading"><LoaderCircle className="spin" size={34} /><span>Carico i dettagli…</span></div>
  }
  if (error || !details) {
    return <div className="tv-screen-error"><strong>Dettagli non disponibili</strong><p>{error || 'Contenuto non trovato'}</p></div>
  }

  const title = mediaTitle(details)
  const year = mediaYear(details)
  const seasons: TmdbSeason[] = (details.seasons || []).filter((item) => item.season_number > 0)
  const resume = mediaType === 'tv' ? seriesResume(progress, id) : undefined
  const movieProgress = progress[progressKey('movie', id)]
  const moviePercent = progressPercent(movieProgress)
  const resumeLabel = mediaType === 'tv' && resume
    ? `Riprendi S${resume.season} · E${resume.episode}`
    : mediaType === 'movie' && moviePercent > 0 && moviePercent < 98
      ? 'Riprendi'
      : 'Riproduci'
  const runtime = mediaType === 'movie' ? formatRuntime(details.runtime) : formatRuntime(details.episode_run_time?.[0])
  const genres = (details.genres || []).map((item) => item.name)
  const cast = (details.credits?.cast || []).slice(0, 6)
  const recommendations = toCards(details.recommendations?.results, mediaType)

  const playDefault = () => {
    if (mediaType === 'tv') {
      if (resume) onPlay('tv', id, resume.season, resume.episode)
      else onPlay('tv', id, seasons[0]?.season_number || 1, 1)
      return
    }
    onPlay('movie', id)
  }

  const numberOfSeasons = mediaType === 'tv' ? details.number_of_seasons : undefined

  return (
    <div className="tv-detail" data-focus-page>
      <div
        className="tv-detail-backdrop"
        style={{ backgroundImage: details.backdrop_path ? `url(${backdropUrl(details.backdrop_path)})` : undefined }}
      >
        <div className="tv-detail-fade" />
      </div>

      <div className="tv-detail-content">
        <header className="tv-detail-head">
          <span className="tvhero-kicker">{mediaType === 'tv' ? 'SERIE TV' : 'FILM'}</span>
          <h1 className="tv-detail-title">{title}</h1>
          <div className="tv-detail-meta">
            {year && <span>{year}</span>}
            {runtime && <span><Clock3 size={15} />{runtime}</span>}
            {typeof details.vote_average === 'number' && details.vote_average > 0 && (
              <span className="tv-detail-rating"><Star size={15} fill="currentColor" />{details.vote_average.toFixed(1)}</span>
            )}
            {numberOfSeasons ? <span>{numberOfSeasons} {numberOfSeasons === 1 ? 'stagione' : 'stagioni'}</span> : null}
            {genres.length > 0 && <span className="tv-detail-chip-genres">{genres.slice(0, 3).join(' · ')}</span>}
          </div>
          <p className="tv-detail-overview">{details.overview || 'Nessuna trama disponibile in italiano.'}</p>
          <div className="tvhero-actions" data-focus-row>
            <button type="button" className="tvbtn tvbtn--primary" data-focusable data-focus-initial onClick={playDefault}>
              <Play size={20} fill="currentColor" />{resumeLabel}
            </button>
            <button
              type="button"
              className={`tvbtn ${favorite ? 'is-on' : ''}`}
              data-focusable
              onClick={() => onToggleFavorite({ mediaType, id, title, poster: posterUrl(details.poster_path), year })}
            >
              {favorite ? <Check size={20} /> : <Plus size={20} />}{favorite ? 'Nella lista' : 'La mia lista'}
            </button>
          </div>
          {cast.length > 0 && <p className="tv-detail-cast"><strong>Cast</strong> {cast.map((person) => person.name).join(', ')}</p>}
        </header>

        {mediaType === 'tv' && (
          <section className="tv-detail-episodes">
            <div className="tv-detail-section-head">
              <h2>Episodi</h2>
              {seasons.length > 1 && (
                <div className="tv-season-tabs" data-focus-row data-focus-scroller>
                  {seasons.map((item) => (
                    <button
                      key={item.season_number}
                      type="button"
                      className={`tv-season-tab ${item.season_number === season ? 'is-active' : ''}`}
                      data-focusable
                      onClick={() => setSeason(item.season_number)}
                    >
                      {item.name || `Stagione ${item.season_number}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {episodesLoading ? (
              <div className="tvrow-loading"><LoaderCircle className="spin" size={20} /></div>
            ) : episodes.length === 0 ? (
              <p className="tv-detail-muted">Nessun episodio disponibile per questa stagione.</p>
            ) : (
              <div className="tv-episode-rail" data-focus-row data-focus-scroller>
                {episodes.map((episode) => {
                  const entry = episodeProgress(progress, id, episode.season_number, episode.episode_number)
                  const percent = progressPercent(entry)
                  const epTitle = episode.name || `Episodio ${episode.episode_number}`
                  return (
                    <button
                      key={episode.id}
                      type="button"
                      className="tv-episode"
                      data-focusable
                      onClick={() => onPlay('tv', id, episode.season_number, episode.episode_number)}
                    >
                      <span className="tv-episode-thumb">
                        {episode.still_path ? <img src={posterUrl(episode.still_path, 'w300')} alt="" loading="lazy" /> : <Play size={22} fill="currentColor" />}
                        <span className="tv-episode-num">{episode.episode_number}</span>
                        {percent > 0 && <span className="tv-episode-bar"><span style={{ width: `${percent}%` }} /></span>}
                      </span>
                      <span className="tv-episode-title">{epTitle}</span>
                      {formatRuntime(episode.runtime) && <span className="tv-episode-sub">{formatRuntime(episode.runtime)}</span>}
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {recommendations.length > 0 && (
          <div className="tv-rows tv-detail-reco">
            <TvRow
              shelf={{ id: 'reco', title: 'Titoli simili', load: async () => recommendations }}
              progress={progress}
              onSelect={onOpenDetail}
            />
          </div>
        )}
      </div>
    </div>
  )
}
