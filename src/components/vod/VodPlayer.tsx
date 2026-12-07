import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Captions,
  Check,
  CircleAlert,
  Info,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { MediaType, ProgressMap } from '../../types'
import { mediaTitle, mediaYear, movieDetails, posterUrl, seasonDetails, tvDetails, type TmdbEpisode } from '../../lib/tmdb'
import { episodeProgress, nextEpisode, progressKey, resumePosition } from '../../lib/progress'
import { buildStreamUrl } from '../../lib/vixsrc'
import { formatClock } from '../../lib/format'
import { enterPlayerFullscreen, exitPlayerFullscreen, type FullscreenMode } from '../../lib/fullscreen'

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

interface VodPlayerProps {
  mediaType: MediaType
  id: number
  season?: number
  episode?: number
  progress: ProgressMap
  onBack: () => void
  onOpenDetail: () => void
  onProgress: (payload: VodProgressPayload) => void
  onPlayEpisode: (season: number, episode: number) => void
}

interface QualityLevel {
  index: number
  height: number
  bitrate: number
}

type HlsInstance = import('hls.js').default

interface HlsErrorData {
  fatal?: boolean
  type?: string
  details?: string
  reason?: string
  response?: { code?: number }
}

function hlsErrorMessage(data: HlsErrorData): string {
  const details = data.details || ''
  if (/manifestLoadError|manifestParsingError/i.test(details)) return 'Il manifest del provider non è disponibile o non è valido.'
  if (/keyLoadError|keySystemError/i.test(details)) return 'Impossibile decifrare il flusso (chiave non disponibile).'
  if (/levelLoadError|fragLoadError|fragParsingError/i.test(details)) return 'Il provider non consegna i segmenti video. Riprova tra poco.'
  if (/bufferStalledError|bufferAppendError/i.test(details)) return 'Il buffering si è bloccato: prova a riavviare la riproduzione.'
  if (/networkError/i.test(details) || data.type === 'networkError') return 'Errore di rete durante il download del flusso.'
  if (/mediaError/i.test(details) || data.type === 'mediaError') return 'Errore di decodifica del flusso.'
  return `Riproduzione non riuscita${details ? `: ${details}` : ''}.`
}

export function VodPlayer({ mediaType, id, season, episode, progress, onBack, onOpenDetail, onProgress, onPlayEpisode }: VodPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<HlsInstance | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const lastSavedRef = useRef(0)
  const resumeAppliedRef = useRef(false)
  const progressRef = useRef(progress)
  progressRef.current = progress

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null)
  const [resolveError, setResolveError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [buffering, setBuffering] = useState(false)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(0.9)
  const [muted, setMuted] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenMode, setFullscreenMode] = useState<FullscreenMode>('none')
  const [playbackRate, setPlaybackRate] = useState(1)
  const [autoNextIn, setAutoNextIn] = useState<number | null>(null)
  const [levels, setLevels] = useState<QualityLevel[]>([])
  const [currentLevel, setCurrentLevel] = useState(-1)
  const [audioTracks, setAudioTracks] = useState<Array<{ name?: string; lang?: string }>>([])
  const [audioTrack, setAudioTrack] = useState(0)
  const [subtitles, setSubtitles] = useState<Array<{ index: number; label: string }>>([])
  const [subtitleIndex, setSubtitleIndex] = useState(-1)
  const [title, setTitle] = useState('')
  const [year, setYear] = useState<string | undefined>()
  const [poster, setPoster] = useState<string | undefined>()
  const [episodes, setEpisodes] = useState<TmdbEpisode[]>([])
  const [nativeLauncher, setNativeLauncher] = useState(false)
  const openedForRef = useRef<string | null>(null)
  const platform = window.iptv.platform || 'desktop'
  const androidNative = platform === 'android'
  const playerLabel = mediaType === 'tv'
    ? `${title || 'Serie'}${season && episode ? ` · S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}` : ''}`
    : title || 'Film'

  const savedEntry = progress[progressKey(mediaType, id, season, episode)]
  const showControls = useCallback(() => {
    setControlsVisible(true)
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setControlsVisible(false)
    }, 3200)
  }, [])

  const openNative = useCallback((startAt?: number) => {
    if (!androidNative || !resolvedUrl || !window.iptv.nativePlayerOpen) return
    const entry = progressRef.current[progressKey(mediaType, id, season, episode)]
    const start = startAt ?? resumePosition(entry, entry?.duration || 0)
    setNativeLauncher(false)
    setError('')
    setLoading(true)
    void (async () => {
      try {
        const result = await window.iptv.nativePlayerOpen!({
          url: resolvedUrl,
          title: playerLabel,
          startPosition: start,
          isLive: false,
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
          headers: { Referer: 'https://vixsrc.to/', Origin: 'https://vixsrc.to', Accept: '*/*' },
          referer: 'https://vixsrc.to/',
        })
        setLoading(false)
        if (!result.ok) {
          setError(result.error || 'Player nativo non disponibile')
          return
        }
        const position = Number(result.position) || 0
        const total = Number(result.duration) || 0
        if (total > 0) {
          onProgress({
            mediaType,
            tmdbId: id,
            season,
            episode,
            position,
            duration: total,
            title: title || undefined,
            poster,
          })
        }
        setCurrentTime(position)
        setDuration(total)
        if (result.ended) setEnded(true)
        else setNativeLauncher(true)
      } catch {
        setLoading(false)
        setError('Player nativo non disponibile')
      }
    })()
  }, [androidNative, episode, id, mediaType, onProgress, playerLabel, poster, resolvedUrl, season, title])

  useEffect(() => {
    let active = true
    const request = mediaType === 'tv' ? tvDetails(id) : movieDetails(id)
    request
      .then((result) => {
        if (!active) return
        setTitle(mediaTitle(result))
        setYear(mediaYear(result))
        setPoster(posterUrl(result.poster_path))
      })
      .catch(() => { if (active) setTitle('') })
    return () => { active = false }
  }, [id, mediaType])

  useEffect(() => {
    if (mediaType !== 'tv' || !season) return
    let active = true
    seasonDetails(id, season)
      .then((result) => { if (active) setEpisodes(result.episodes || []) })
      .catch(() => { if (active) setEpisodes([]) })
    return () => { active = false }
  }, [id, mediaType, season])

  useEffect(() => {
    let active = true
    setLoading(true)
    setResolveError('')
    setError('')
    setEnded(false)
    setResolvedUrl(null)
    setDuration(0)
    setCurrentTime(0)
    setLevels([])
    setAudioTracks([])
    setSubtitles([])
    setSubtitleIndex(-1)
    resumeAppliedRef.current = false
    window.iptv.vodResolve({ mediaType, tmdbId: id, season, episode })
      .then((result) => {
        if (!active) return
        if (result.ok) setResolvedUrl(result.url)
        else { setResolveError(result.error); setLoading(false) }
      })
      .catch(() => { if (active) { setResolveError('Provider non raggiungibile'); setLoading(false) } })
    return () => { active = false }
  }, [attempt, episode, id, mediaType, season])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !resolvedUrl) return
    if (androidNative) return
    let disposed = false
    let hls: HlsInstance | null = null
    let recoveries = 0
    let nativeHlsCleanup: (() => void) | null = null

    const applyResume = () => {
      if (disposed || resumeAppliedRef.current) return
      const total = video.duration
      if (!Number.isFinite(total) || total <= 0) return
      resumeAppliedRef.current = true
      const entry = progressRef.current[progressKey(mediaType, id, season, episode)]
      const resume = resumePosition(entry, entry?.duration || 0)
      if (resume > 0 && total > resume + 10) {
        video.currentTime = resume
        setCurrentTime(resume)
        lastSavedRef.current = resume
      }
    }

    const start = async () => {
      try {
        await window.iptv.setStreamHeaders(resolvedUrl, { Referer: 'https://vixsrc.to/', Origin: 'https://vixsrc.to' })
        if (disposed) return
        const module = await import('hls.js')
        if (disposed) return
        const HlsClass = module.default
        if (!HlsClass.isSupported()) {
          // iOS/Safari: HLS nativo, senza MSE.
          const syncNativeTracks = () => {
            if (disposed) return
            const tracks = Array.from(video.textTracks)
            setSubtitles(tracks.map((track, index) => ({
              index,
              label: track.label || track.language || `Sottotitoli ${index + 1}`,
            })))
            const showing = tracks.findIndex((track) => track.mode === 'showing')
            setSubtitleIndex(showing)
          }
          const onLoaded = () => {
            if (disposed) return
            setDuration(video.duration || 0)
            setLoading(false)
            syncNativeTracks()
            applyResume()
            void video.play().catch(() => setPlaying(false))
          }
          video.textTracks.addEventListener('addtrack', syncNativeTracks)
          video.textTracks.addEventListener('change', syncNativeTracks)
          video.addEventListener('loadedmetadata', onLoaded, { once: true })
          video.src = resolvedUrl
          nativeHlsCleanup = () => {
            video.textTracks.removeEventListener('addtrack', syncNativeTracks)
            video.textTracks.removeEventListener('change', syncNativeTracks)
            video.removeEventListener('loadedmetadata', onLoaded)
          }
          return
        }
        hls = new HlsClass({ enableWorker: true, backBufferLength: 90, lowLatencyMode: false })
        hlsRef.current = hls

        hls.on(HlsClass.Events.MANIFEST_PARSED, () => {
          if (disposed) return
          setLevels((hls?.levels || []).map((level, index) => ({
            index,
            height: level.height,
            bitrate: level.bitrate,
          })))
          setDuration(video.duration || 0)
          setLoading(false)
          applyResume()
          void video.play().catch(() => setPlaying(false))
        })
        hls.on(HlsClass.Events.LEVELS_UPDATED, () => {
          if (disposed) return
          setLevels((hls?.levels || []).map((level, index) => ({
            index,
            height: level.height,
            bitrate: level.bitrate,
          })))
        })
        hls.on(HlsClass.Events.LEVEL_SWITCHED, (_event, data) => {
          if (disposed) return
          setCurrentLevel(hls?.autoLevelEnabled ? -1 : data.level)
        })
        hls.on(HlsClass.Events.AUDIO_TRACKS_UPDATED, () => {
          if (disposed || !hls) return
          setAudioTracks(hls.audioTracks.map((track) => ({
            name: track.name || track.lang || undefined,
            lang: track.lang || undefined,
          })))
          setAudioTrack(hls.audioTrack)
        })
        hls.on(HlsClass.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
          if (disposed) return
          setAudioTrack(data.id)
        })
        hls.on(HlsClass.Events.SUBTITLE_TRACKS_UPDATED, () => {
          if (disposed || !hls) return
          setSubtitles(hls.subtitleTracks.map((track, index) => ({
            index,
            label: track.name || track.lang || `Sottotitoli ${index + 1}`,
          })))
        })
        hls.on(HlsClass.Events.SUBTITLE_TRACK_SWITCH, (_event, data) => {
          if (disposed) return
          setSubtitleIndex(data.id)
        })
        hls.on(HlsClass.Events.ERROR, (_event, data) => {
          if (disposed) return
          console.error('HLS error', JSON.stringify({
            fatal: data.fatal,
            type: data.type,
            details: data.details,
            reason: data.reason,
            status: data.response?.code,
          }))
          if (!data.fatal) return
          if (recoveries < 2 && data.type === 'networkError' && hls) {
            recoveries += 1
            hls.startLoad()
            return
          }
          if (recoveries < 2 && data.type === 'mediaError' && hls) {
            recoveries += 1
            hls.recoverMediaError()
            return
          }
          setError(hlsErrorMessage(data))
          setLoading(false)
        })

        hls.attachMedia(video)
        hls.loadSource(resolvedUrl)
      } catch (reason) {
        if (disposed) return
        console.error('HLS setup error', reason)
        setError(reason instanceof Error ? reason.message : 'Impossibile avviare il player')
        setLoading(false)
      }
    }

    void start()
    return () => {
      disposed = true
      if (nativeHlsCleanup) nativeHlsCleanup()
      if (hls) hls.destroy()
      hlsRef.current = null
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } catch {}
    }
  }, [attempt, androidNative, episode, id, mediaType, resolvedUrl, season])

  useEffect(() => {
    if (androidNative || !resolvedUrl) return
    const video = videoRef.current
    if (!video) return
    let stopped = false

    const tryResume = () => {
      if (stopped || resumeAppliedRef.current) return
      const entry = progressRef.current[progressKey(mediaType, id, season, episode)]
      const resume = resumePosition(entry, entry?.duration || 0)
      if (resume <= 0) {
        resumeAppliedRef.current = true
        return
      }
      const total = Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : (entry?.duration || 0)
      if (total > 0 && resume > total - 10) {
        resumeAppliedRef.current = true
        return
      }
      if (video.readyState < 1) return
      try {
        video.currentTime = resume
      } catch {
        return
      }
      resumeAppliedRef.current = true
      lastSavedRef.current = resume
      setCurrentTime(resume)
    }

    const events: Array<keyof HTMLMediaElementEventMap> = ['loadedmetadata', 'loadeddata', 'durationchange', 'canplay', 'playing']
    events.forEach((name) => video.addEventListener(name, tryResume))
    const timer = window.setInterval(tryResume, 500)
    const stopTimer = window.setTimeout(() => {
      stopped = true
      window.clearInterval(timer)
    }, 25000)
    tryResume()

    return () => {
      stopped = true
      window.clearInterval(timer)
      window.clearTimeout(stopTimer)
      events.forEach((name) => video.removeEventListener(name, tryResume))
    }
  }, [androidNative, resolvedUrl, mediaType, id, season, episode])

  useEffect(() => {
    if (!androidNative || !resolvedUrl) return
    if (openedForRef.current === resolvedUrl) return
    openedForRef.current = resolvedUrl
    openNative()
  }, [androidNative, openNative, resolvedUrl])

  useEffect(() => {
    if (!androidNative || !window.iptv.onNativePlayerEvent) return
    return window.iptv.onNativePlayerEvent((event) => {
      const position = Number(event.position) || 0
      const total = Number(event.duration) || 0
      setCurrentTime(position)
      setDuration(total)
      if (total > 0) {
        onProgress({
          mediaType,
          tmdbId: id,
          season,
          episode,
          position,
          duration: total,
          title: title || undefined,
          poster,
        })
      }
      if (event.type === 'finished') {
        setPlaying(false)
        if (event.ended) setEnded(true)
        else setNativeLauncher(true)
      }
    })
  }, [androidNative, episode, id, mediaType, onProgress, poster, season, title])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = volume
    video.muted = muted
  }, [muted, volume])

  useEffect(() => {
    const handler = () => {
      const active = Boolean(document.fullscreenElement)
      setIsFullscreen(active)
      setFullscreenMode((current) => (active ? 'element' : current === 'element' ? 'none' : current))
      if (active) showControls()
    }
    document.addEventListener('fullscreenchange', handler)
    document.addEventListener('webkitfullscreenchange', handler)
    return () => {
      document.removeEventListener('fullscreenchange', handler)
      document.removeEventListener('webkitfullscreenchange', handler)
    }
  }, [showControls])

  useEffect(() => {
    const unsubscribe = window.iptv.onWindowFullscreenChange?.((value) => {
      setIsFullscreen(value)
      setFullscreenMode(value ? 'window' : 'none')
      if (value) showControls()
    })
    return () => unsubscribe?.()
  }, [showControls])

  useEffect(() => {
    if (!isFullscreen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [isFullscreen])

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate
  }, [playbackRate])

  useEffect(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    if (!playing) setControlsVisible(true)
    else showControls()
  }, [playing, showControls])

  const report = useCallback((force = false) => {
    const video = videoRef.current
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return
    if (!force && Math.abs(video.currentTime - lastSavedRef.current) < 5) return
    lastSavedRef.current = video.currentTime
    onProgress({
      mediaType,
      tmdbId: id,
      season,
      episode,
      position: video.currentTime,
      duration: video.duration,
      title: title || undefined,
      poster,
    })
  }, [episode, id, mediaType, onProgress, poster, season, title])

  useEffect(() => {
    const flush = () => report(true)
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [report])

  const togglePlayback = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => setError('Impossibile avviare la riproduzione.'))
    else video.pause()
  }, [])

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta))
    setCurrentTime(video.currentTime)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (platform === 'ios' && video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen()
      return
    }
    if (document.fullscreenElement || fullscreenMode === 'element') {
      await exitPlayerFullscreen(fullscreenMode)
      setFullscreenMode('none')
      setIsFullscreen(false)
      return
    }
    if (fullscreenMode === 'window') {
      await exitPlayerFullscreen('window')
      setFullscreenMode('none')
      setIsFullscreen(false)
      return
    }
    const stage = stageRef.current
    if (!stage) return
    const mode = await enterPlayerFullscreen(stage)
    setFullscreenMode(mode)
    setIsFullscreen(true)
    showControls()
  }, [fullscreenMode, platform, showControls])

  const togglePip = async () => {
    const video = videoRef.current
    if (!video || !document.pictureInPictureEnabled) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await video.requestPictureInPicture()
    } catch {}
  }

  const changeLevel = (value: number) => {
    const hls = hlsRef.current
    if (!hls) return
    hls.currentLevel = value
    setCurrentLevel(value)
  }

  const changeAudio = (value: number) => {
    const hls = hlsRef.current
    if (!hls) return
    hls.audioTrack = value
    setAudioTrack(value)
  }

  const changeSubtitle = (value: number) => {
    const hls = hlsRef.current
    if (!hls) {
      const video = videoRef.current
      if (!video) return
      Array.from(video.textTracks).forEach((track, index) => {
        track.mode = index === value ? 'showing' : 'disabled'
      })
      setSubtitleIndex(value)
      return
    }
    hls.subtitleTrack = value
    setSubtitleIndex(value)
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (document.documentElement.classList.contains('tv')) return
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (event.key === 'Escape' && fullscreenMode === 'window') {
        event.preventDefault()
        void exitPlayerFullscreen('window')
        setFullscreenMode('none')
        setIsFullscreen(false)
        return
      }
      if (event.code === 'Space') { event.preventDefault(); showControls(); togglePlayback() }
      else if (event.key === 'ArrowRight') { event.preventDefault(); showControls(); seekBy(10) }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); showControls(); seekBy(-10) }
      else if (event.key === 'ArrowUp') { event.preventDefault(); showControls(); setVolume((value) => Math.min(1, value + 0.05)) }
      else if (event.key === 'ArrowDown') { event.preventDefault(); showControls(); setVolume((value) => Math.max(0, value - 0.05)) }
      else if (event.key.toLowerCase() === 'f') { event.preventDefault(); void toggleFullscreen() }
      else if (event.key.toLowerCase() === 'm') { event.preventDefault(); showControls(); setMuted((value) => !value) }
      else if (event.key.toLowerCase() === 'p') { event.preventDefault(); void togglePip() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [fullscreenMode, seekBy, showControls, toggleFullscreen, togglePlayback])

  const upcoming = mediaType === 'tv' && episode ? nextEpisode(episodes, episode) : undefined

  useEffect(() => {
    if (autoNextIn === null || !upcoming || !season) return
    if (autoNextIn <= 0) {
      setAutoNextIn(null)
      onPlayEpisode(season, upcoming)
      return
    }
    const timer = window.setTimeout(() => setAutoNextIn((value) => (value === null ? null : value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [autoNextIn, onPlayEpisode, season, upcoming])

  useEffect(() => {
    setAutoNextIn(null)
  }, [episode, id, season])

  const fallbackUrl = buildStreamUrl({ mediaType, tmdbId: id, season, episode })
  const currentEpisodeProgress = mediaType === 'tv' && season && episode
    ? episodeProgress(progress, id, season, episode)
    : savedEntry

  return (
    <div className="vod-page vod-player-page">
      <header className="vod-player-bar">
        <button className="vod-back" onClick={onBack}><ArrowLeft size={16} />Indietro</button>
        <div className="vod-player-title">
          <strong>{playerLabel}</strong>
          {year && <small>{year}</small>}
        </div>
        <div className="vod-player-actions">
          <button className="button button--ghost" onClick={onOpenDetail}><Info size={15} />Dettagli</button>
          <button className="button button--ghost" onClick={toggleFullscreen}>
            {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}{isFullscreen ? 'Esci' : 'Schermo intero'}
          </button>
          <button className="button button--ghost" onClick={() => void window.iptv.openExternal(fallbackUrl)}>Apri nel browser</button>
        </div>
      </header>

      <div
        className={`vod-player-stage native-player ${isFullscreen ? 'is-fullscreen' : ''} ${fullscreenMode === 'window' ? 'is-window-fullscreen' : ''} ${controlsVisible ? 'controls-visible' : 'controls-hidden'}`}
        ref={stageRef}
        onDoubleClick={() => void toggleFullscreen()}
        onPointerMove={() => showControls()}
        onPointerDown={() => showControls()}
        onPointerLeave={() => { if (playing) setControlsVisible(false) }}
      >
        {androidNative ? (
          <div className="native-launcher">
            {poster && <img src={poster} alt="" />}
            <div className="native-launcher-copy">
              <strong>{playerLabel}</strong>
              <p>Riproduzione con il player nativo della TV (ExoPlayer), decodifica hardware.</p>
              <button className="button button--primary" onClick={() => openNative()}>
                <Play size={16} fill="currentColor" />{nativeLauncher ? 'Riprendi' : 'Riproduci'}
              </button>
            </div>
          </div>
        ) : (
          <video
            ref={videoRef}
            className="native-video"
            playsInline
            onClick={() => { showControls(); togglePlayback() }}
            onPlay={() => { setPlaying(true); setEnded(false); setBuffering(false); setAutoNextIn(null); showControls() }}
            onPause={() => { setPlaying(false); setControlsVisible(true); report(true) }}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => { setPlaying(true); setBuffering(false); setError('') }}
            onLoadedMetadata={() => { setDuration(videoRef.current?.duration || 0); if (videoRef.current) videoRef.current.playbackRate = playbackRate }}
            onDurationChange={() => setDuration(videoRef.current?.duration || 0)}
            onTimeUpdate={() => { setCurrentTime(videoRef.current?.currentTime || 0); report(false) }}
            onSeeked={() => { setCurrentTime(videoRef.current?.currentTime || 0); report(true) }}
            onEnded={() => {
              setPlaying(false)
              setEnded(true)
              setControlsVisible(true)
              report(true)
              if (upcoming && season) setAutoNextIn(8)
            }}
          />
        )}

        {isFullscreen && (
          <div className="stage-topbar">
            <div className="stage-channel">
              {poster && <img className="stage-channel-poster" src={poster} alt="" />}
              <div>
                <strong>{playerLabel}</strong>
                <span>{year ? `${year} · ` : ''}{playing ? 'In riproduzione' : 'In pausa'}</span>
              </div>
            </div>
            <div className="stage-topbar-actions">
              <button className="button button--ghost" onClick={onOpenDetail}><Info size={15} />Dettagli</button>
              <button className="icon-button" onClick={() => void toggleFullscreen()} aria-label="Esci da schermo intero" title="Esci (Esc)"><Minimize size={18} /></button>
            </div>
          </div>
        )}

        {loading && !resolveError && !error && (
          <div className="video-overlay"><LoaderCircle className="spin" size={34} /><span>Preparazione del flusso…</span></div>
        )}
        {buffering && !loading && !error && !androidNative && (
          <div className="native-buffering"><LoaderCircle className="spin" size={30} /></div>
        )}
        {resolveError && (
          <div className="video-overlay video-error">
            <CircleAlert size={38} />
            <strong>Contenuto non disponibile</strong>
            <p>{resolveError}</p>
            <div className="native-error-actions">
              <button className="button button--primary" onClick={() => setAttempt((value) => value + 1)}><RotateCcw size={16} />Riprova</button>
              <button className="button button--secondary" onClick={() => void window.iptv.openExternal(fallbackUrl)}>Apri nel browser</button>
            </div>
          </div>
        )}
        {error && !resolveError && (
          <div className="video-overlay video-error">
            <CircleAlert size={38} />
            <strong>Riproduzione non disponibile</strong>
            <p>{error}</p>
            <div className="native-error-actions">
              <button className="button button--primary" onClick={() => setAttempt((value) => value + 1)}><RotateCcw size={16} />Riprova</button>
              <button className="button button--secondary" onClick={() => void window.iptv.openExternal(fallbackUrl)}>Apri nel browser</button>
            </div>
          </div>
        )}

        {!loading && !resolveError && !error && !playing && !ended && !androidNative && (
          <button className="center-play" onClick={togglePlayback} aria-label="Riproduci"><Play size={34} fill="currentColor" /></button>
        )}

        {!androidNative && ended && (
          <div className="native-ended">
            <Check size={28} />
            <strong>Riproduzione terminata</strong>
            {upcoming && season ? (
              <>
                <button className="button button--primary" onClick={() => { setAutoNextIn(null); onPlayEpisode(season, upcoming) }}>
                  <SkipForward size={16} />Prossimo episodio · E{String(upcoming).padStart(2, '0')}
                </button>
                {autoNextIn !== null && (
                  <div className="native-next-countdown">
                    <span>Prossimo episodio tra <strong>{autoNextIn}s</strong></span>
                    <button onClick={() => setAutoNextIn(null)}>Annulla</button>
                  </div>
                )}
              </>
            ) : (
              <button className="button button--secondary" onClick={() => { setAutoNextIn(null); const video = videoRef.current; if (!video) return; video.currentTime = 0; setEnded(false); void video.play().catch(() => {}) }}>
                <RotateCcw size={16} />Rivedi
              </button>
            )}
          </div>
        )}

        {androidNative && ended && (
          <div className="native-ended">
            <Check size={28} />
            <strong>Riproduzione terminata</strong>
            {upcoming && season ? (
              <button className="button button--primary" onClick={() => onPlayEpisode(season, upcoming)}>
                <SkipForward size={16} />Prossimo episodio · E{String(upcoming).padStart(2, '0')}
              </button>
            ) : (
              <button className="button button--secondary" onClick={() => { setEnded(false); openNative(0) }}>
                <RotateCcw size={16} />Rivedi
              </button>
            )}
          </div>
        )}

        {!loading && !resolveError && !error && !androidNative && (
          <div className={`native-controls ${controlsVisible || !playing ? 'is-visible' : ''}`}>
            <div className="native-progress-row">
              <span>{formatClock(currentTime)}</span>
              <input
                className="native-seek"
                type="range"
                min={0}
                max={duration || 0}
                step={0.5}
                value={Math.min(currentTime, duration || 0)}
                aria-label="Avanzamento"
                onChange={(event) => {
                  const video = videoRef.current
                  if (!video) return
                  video.currentTime = Number(event.target.value)
                  setCurrentTime(video.currentTime)
                }}
              />
              <span>{formatClock(duration)}</span>
            </div>
            <div className="native-buttons">
              <button onClick={togglePlayback} aria-label={playing ? 'Pausa' : 'Play'}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
              <div className="native-volume">
                <button onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Riattiva audio' : 'Disattiva audio'}>{muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
                <input aria-label="Volume" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(event) => { setVolume(Number(event.target.value)); setMuted(false) }} />
              </div>
              <div className="native-selectors">
                {subtitles.length > 0 && (
                  <label className="native-select">
                    <Captions size={16} />
                    <select aria-label="Sottotitoli" value={subtitleIndex} onChange={(event) => changeSubtitle(Number(event.target.value))}>
                      <option value={-1}>Sottotitoli off</option>
                      {subtitles.map((item) => <option value={item.index} key={item.index}>{item.label}</option>)}
                    </select>
                  </label>
                )}
                {audioTracks.length > 1 && (
                  <select aria-label="Traccia audio" value={audioTrack} onChange={(event) => changeAudio(Number(event.target.value))}>
                    {audioTracks.map((track, index) => <option value={index} key={index}>{track.name || track.lang || `Audio ${index + 1}`}</option>)}
                  </select>
                )}
                {levels.length > 1 && (
                  <select aria-label="Qualità video" value={currentLevel} onChange={(event) => changeLevel(Number(event.target.value))}>
                    <option value={-1}>Auto</option>
                    {levels.map((level) => <option value={level.index} key={level.index}>{level.height ? `${level.height}p` : `${Math.round(level.bitrate / 1000)} kbps`}</option>)}
                  </select>
                )}
                <select
                  className="native-speed"
                  aria-label="Velocità di riproduzione"
                  value={playbackRate}
                  onChange={(event) => {
                    const rate = Number(event.target.value)
                    setPlaybackRate(rate)
                    if (videoRef.current) videoRef.current.playbackRate = rate
                  }}
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                    <option value={rate} key={rate}>{rate === 1 ? '1×' : `${rate}×`}</option>
                  ))}
                </select>
              </div>
              {document.pictureInPictureEnabled && <button onClick={() => void togglePip()} aria-label="Finestra flottante" title="Finestra flottante (P)"><PictureInPicture2 size={19} /></button>}
              <button onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? 'Esci da schermo intero' : 'Schermo intero'} title="Schermo intero (F)">{isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}</button>
            </div>
          </div>
        )}
      </div>

      <footer className="vod-player-footer">
        {currentEpisodeProgress && currentEpisodeProgress.position > 0 ? (
          <span className="vod-provider-note"><Check size={14} />Ripresa da {formatClock(currentEpisodeProgress.position)} · salvataggio automatico</span>
        ) : (
          <span className="vod-provider-note"><Check size={14} />Posizione salvata automaticamente</span>
        )}
        <span className="vod-provider-note"><Info size={14} />{androidNative ? 'Player nativo ExoPlayer · salvataggio automatico' : 'Spazio play/pausa · ← → 10 s · F schermo intero · M muto · P finestra flottante'}</span>
      </footer>
    </div>
  )
}
