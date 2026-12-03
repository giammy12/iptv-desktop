import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, LoaderCircle, Play, RotateCcw, SkipForward } from 'lucide-react'
import type { Channel, MediaType, ProgressMap } from '../../types'
import { mediaTitle, movieDetails, posterUrl, seasonDetails, tvDetails, type TmdbEpisode } from '../../lib/tmdb'
import { nextEpisode, progressKey, resumePosition } from '../../lib/progress'

export interface VodProgressPayload {
  mediaType: MediaType
  tmdbId: number
  season?: number
  episode?: number
  position: number
  duration: number
  title?: string
  poster?: string
}

export type PlayTarget =
  | { kind: 'vod'; mediaType: MediaType; id: number; season?: number; episode?: number }
  | { kind: 'live'; channel: Channel }

interface TvPlayerProps {
  target: PlayTarget
  progress: ProgressMap
  onExit: () => void
  onProgress: (payload: VodProgressPayload) => void
  onPlayEpisode: (season: number, episode: number) => void
}

const PROVIDER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

export function TvPlayer({ target, progress, onExit, onProgress, onPlayEpisode }: TvPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<{ destroy: () => void } | null>(null)
  const progressRef = useRef(progress)
  progressRef.current = progress
  const openedRef = useRef(false)

  const [title, setTitle] = useState(target.kind === 'live' ? target.channel.name : '')
  const [poster, setPoster] = useState<string | undefined>()
  const [episodes, setEpisodes] = useState<TmdbEpisode[]>([])
  const [status, setStatus] = useState<'loading' | 'playing' | 'paused' | 'ended' | 'error'>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const native = typeof window.iptv?.nativePlayerOpen === 'function'

  const season = target.kind === 'vod' ? target.season : undefined
  const episode = target.kind === 'vod' ? target.episode : undefined

  const label = target.kind === 'live'
    ? title
    : target.mediaType === 'tv'
      ? `${title || 'Serie'}${season && episode ? ` · S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}` : ''}`
      : title || 'Film'

  // Metadati (titolo/poster/episodi) per i contenuti VOD.
  useEffect(() => {
    if (target.kind !== 'vod') return
    let active = true
    const request = target.mediaType === 'tv' ? tvDetails(target.id) : movieDetails(target.id)
    request.then((result) => {
      if (!active) return
      setTitle(mediaTitle(result))
      setPoster(posterUrl(result.poster_path))
    }).catch(() => {})
    return () => { active = false }
  }, [target])

  useEffect(() => {
    if (target.kind !== 'vod' || target.mediaType !== 'tv' || !target.season) return
    let active = true
    seasonDetails(target.id, target.season)
      .then((result) => { if (active) setEpisodes(result.episodes || []) })
      .catch(() => { if (active) setEpisodes([]) })
    return () => { active = false }
  }, [target])

  const saveProgress = useCallback((position: number, duration: number) => {
    if (target.kind !== 'vod' || duration <= 0) return
    onProgress({
      mediaType: target.mediaType,
      tmdbId: target.id,
      season: target.season,
      episode: target.episode,
      position,
      duration,
      title: title || undefined,
      poster,
    })
  }, [target, title, poster, onProgress])

  // Avvio del player nativo (percorso principale su Android TV).
  const openNative = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      let url: string
      let referer: string | undefined
      let headers: Record<string, string> = {}
      let userAgent = PROVIDER_UA
      let manifestType: 'dash' | 'hls' | 'mpegts' | 'native' | undefined
      let clearKeys: Record<string, string> | undefined
      const isLive = target.kind === 'live'

      if (target.kind === 'vod') {
        const resolved = await window.iptv.vodResolve({ mediaType: target.mediaType, tmdbId: target.id, season: target.season, episode: target.episode })
        if (!resolved.ok) { setError(resolved.error); setStatus('error'); return }
        url = resolved.url
        referer = resolved.referer
        headers = { Referer: resolved.referer, Origin: 'https://vixsrc.to', Accept: '*/*' }
        manifestType = 'hls'
      } else {
        url = target.channel.url
        referer = target.channel.referrer
        userAgent = target.channel.userAgent || PROVIDER_UA
        headers = { ...(target.channel.headers || {}) }
        manifestType = target.channel.manifestType
        // Chiavi ClearKey del canale (Sky ecc.): mappa keyId(hex) -> key(hex).
        const ck: Record<string, string> = { ...(target.channel.clearKeys || {}) }
        if (target.channel.clearKey) ck[target.channel.clearKey.keyId] = target.channel.clearKey.key
        if (Object.keys(ck).length > 0) clearKeys = ck
        if (referer) { headers.Referer = referer; headers.Origin = (() => { try { return new URL(referer).origin } catch { return referer! } })() }
      }

      const start = target.kind === 'vod'
        ? resumePosition(progressRef.current[progressKey(target.mediaType, target.id, target.season, target.episode)], 0)
        : 0

      const result = await window.iptv.nativePlayerOpen!({
        url,
        title: label,
        startPosition: start,
        isLive,
        headers,
        userAgent,
        referer,
        manifestType,
        clearKeys,
      })

      if (!result.ok) { setError(result.error || 'Player nativo non disponibile'); setStatus('error'); return }
      const position = Number(result.position) || 0
      const duration = Number(result.duration) || 0
      saveProgress(position, duration)
      setStatus(result.ended ? 'ended' : 'paused')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Player nativo non disponibile')
      setStatus('error')
    }
  }, [target, label, saveProgress])

  // Percorso web (anteprima/PWA): hls.js su <video>. Su vixsrc di solito fallisce per CORS.
  const openWeb = useCallback(async () => {
    const video = videoRef.current
    if (!video) return
    setStatus('loading')
    setError('')
    try {
      let url: string
      let referer: string | undefined
      if (target.kind === 'vod') {
        const resolved = await window.iptv.vodResolve({ mediaType: target.mediaType, tmdbId: target.id, season: target.season, episode: target.episode })
        if (!resolved.ok) { setError(resolved.error); setStatus('error'); return }
        url = resolved.url
        referer = resolved.referer
      } else {
        url = target.channel.url
        referer = target.channel.referrer
      }
      if (referer) { try { await window.iptv.setStreamHeaders(url, { Referer: referer }) } catch {} }

      if (/\.m3u8|\/playlist\//i.test(url)) {
        const mod = await import('hls.js')
        const Hls = mod.default
        if (Hls.isSupported()) {
          const hls = new Hls({ enableWorker: true })
          hlsRef.current = hls
          hls.loadSource(url)
          hls.attachMedia(video)
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) { setError('Flusso non riproducibile nel browser (CORS). Usa l’app TV.'); setStatus('error') }
          })
        } else {
          video.src = url
        }
      } else {
        video.src = url
      }
      await video.play().catch(() => {})
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Riproduzione non riuscita')
      setStatus('error')
    }
  }, [target])

  useEffect(() => {
    openedRef.current = false
    setStatus('loading')
    if (native) void openNative()
    else void openWeb()
    return () => {
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, target])

  // Eventi dal player nativo (progresso periodico + fine).
  useEffect(() => {
    if (!native || !window.iptv.onNativePlayerEvent) return
    return window.iptv.onNativePlayerEvent((event) => {
      const position = Number(event.position) || 0
      const duration = Number(event.duration) || 0
      saveProgress(position, duration)
      if (event.type === 'finished') setStatus(event.ended ? 'ended' : 'paused')
    })
  }, [native, saveProgress])

  const upcoming = target.kind === 'vod' && target.mediaType === 'tv' && episode ? nextEpisode(episodes, episode) : undefined

  return (
    <div className="tv-player" data-focus-overlay data-focus-page>
      {!native && (
        <video ref={videoRef} className="tv-player-video" playsInline controls={status === 'playing' || status === 'paused'} onPlaying={() => setStatus('playing')} />
      )}

      {status === 'loading' && (
        <div className="tv-player-overlay">
          {poster && <img className="tv-player-poster" src={poster} alt="" />}
          <LoaderCircle className="spin" size={40} />
          <strong>{label}</strong>
          <span>Preparazione del flusso…</span>
        </div>
      )}

      {status === 'error' && (
        <div className="tv-player-overlay tv-player-error">
          <CircleAlert size={44} />
          <strong>Riproduzione non disponibile</strong>
          <p>{error}</p>
          <div className="tvhero-actions">
            <button type="button" className="tvbtn tvbtn--primary" data-focusable data-focus-initial onClick={() => setAttempt((v) => v + 1)}>
              <RotateCcw size={18} />Riprova
            </button>
            <button type="button" className="tvbtn" data-focusable onClick={onExit}>Indietro</button>
          </div>
        </div>
      )}

      {(status === 'paused' || status === 'ended') && native && (
        <div className="tv-player-overlay">
          {poster && <img className="tv-player-poster" src={poster} alt="" />}
          <strong>{label}</strong>
          <span>{status === 'ended' ? 'Riproduzione terminata' : 'In pausa'}</span>
          <div className="tvhero-actions">
            {upcoming && season ? (
              <button type="button" className="tvbtn tvbtn--primary" data-focusable data-focus-initial onClick={() => onPlayEpisode(season, upcoming)}>
                <SkipForward size={18} />Prossimo episodio · E{String(upcoming).padStart(2, '0')}
              </button>
            ) : (
              <button type="button" className="tvbtn tvbtn--primary" data-focusable data-focus-initial onClick={() => setAttempt((v) => v + 1)}>
                <Play size={18} fill="currentColor" />{status === 'ended' ? 'Rivedi' : 'Riprendi'}
              </button>
            )}
            <button type="button" className="tvbtn" data-focusable onClick={onExit}>Indietro</button>
          </div>
        </div>
      )}
    </div>
  )
}
