import { useCallback, useEffect, useRef, useState } from 'react'
import type shaka from 'shaka-player'
import {
  CircleAlert,
  Globe2,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Radio,
  RotateCcw,
  SkipBack,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { Channel, Programme } from '../types'
import { currentProgramme, nextProgramme } from '../lib/epg'
import { formatTime } from '../lib/format'
import { enterPlayerFullscreen, exitPlayerFullscreen, type FullscreenMode } from '../lib/fullscreen'

import { detectStreamFormat, forcedUserAgent } from '../lib/stream'
import { ChannelLogo } from './ChannelLogo'

interface PlayerProps {
  channel?: Channel
  favorite: boolean
  programmes?: Programme[]
  now: number
  onToggleFavorite: (id: string) => void
  onPrevious: () => void
  onNext: () => void
  hasChannels: boolean
  onAddPlaylist: () => void
}

interface QualityLevel {
  index: number
  width: number
  height: number
  bitrate: number
}

interface MpegtsPlayer {
  attachMediaElement: (element: HTMLMediaElement) => void
  load: () => void
  play: () => Promise<void> | void
  pause: () => void
  unload: () => void
  detachMediaElement: () => void
  destroy: () => void
  on: (event: string, listener: (...args: unknown[]) => void) => void
}

interface MpegtsEngine {
  isSupported: () => boolean
  createPlayer: (source: Record<string, unknown>, config?: Record<string, unknown>) => MpegtsPlayer
  Events: { ERROR: string }
}

type ShakaErrorEvent = Event & {
  detail?: {
    category?: number
    code?: number
    message?: string
    data?: unknown
  }
}

function shakaErrorMessage(error: unknown): string {
  const detail = error as ShakaErrorEvent['detail']
  const message = detail?.message || ''
  if (detail?.category === 1) {
    return 'Impossibile scaricare il manifest o i segmenti. Controlla URL, connessione, token e header del canale.'
  }
  if (detail?.category === 3) {
    return 'Errore di decodifica del flusso. Il codec potrebbe non essere supportato.'
  }
  if (detail?.category === 4) {
    return 'Il manifest HLS/DASH non è valido, scaduto o non è nel formato dichiarato.'
  }
  if (detail?.category === 6 || /key system|drm|clearkey|license|eme/i.test(message)) {
    return 'Il manifest o la licenza non espongono un key system ClearKey compatibile.'
  }
  if (/codec|not supported|unsupported/i.test(message)) {
    return 'Il codec di questo canale non è supportato dal player.'
  }
  if (/manifest|network|http|403|404|401/i.test(message)) {
    return 'Impossibile caricare il canale. Controlla token, rete e header.'
  }
  return `Riproduzione non riuscita${message ? `: ${message}` : ''}.`
}

const probeCache = new Map<string, ReturnType<typeof window.iptv.probeStream>>()

function cachedProbe(url: string, options: Parameters<typeof window.iptv.probeStream>[1]) {
  const key = `${url}\n${JSON.stringify(options || {})}`
  const cached = probeCache.get(key)
  if (cached) return cached
  const request = window.iptv.probeStream(url, options)
  probeCache.set(key, request)
  void request.then((result) => {
    if (!result || result.format === 'unknown' || result.format === 'unsupported') probeCache.delete(key)
  }).catch(() => {
    probeCache.delete(key)
  })
  return request
}

export function Player({ channel, favorite, programmes, now, onToggleFavorite, onPrevious, onNext, hasChannels, onAddPlaylist }: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const playerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const webviewHostRef = useRef<HTMLDivElement>(null)
  const shakaRef = useRef<shaka.Player | null>(null)
  const mpegtsRef = useRef<MpegtsPlayer | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const fullscreenActiveRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.85)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [levels, setLevels] = useState<QualityLevel[]>([])
  const [currentLevel, setCurrentLevel] = useState(-1)
  const [audioTracks, setAudioTracks] = useState<Array<{ name?: string; lang?: string }>>([])
  const [audioTrack, setAudioTrack] = useState(0)
  const [subtitles, setSubtitles] = useState<Array<{ index: number; label: string }>>([])
  const [subtitleIndex, setSubtitleIndex] = useState(-1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenMode, setFullscreenMode] = useState<FullscreenMode>('none')
  const [controlsVisible, setControlsVisible] = useState(true)
  const [resolution, setResolution] = useState('')
  const [webFallbackUrl, setWebFallbackUrl] = useState<string | null>(null)
  const [nativeError, setNativeError] = useState('')
  const androidNative = (window.iptv.platform || 'desktop') === 'android'

  const showControls = useCallback((autoHide = true) => {
    setControlsVisible(true)
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    if (!autoHide) return
    hideTimerRef.current = window.setTimeout(() => {
      const video = videoRef.current
      if (fullscreenActiveRef.current && video && !video.paused) setControlsVisible(false)
    }, 3000)
  }, [])

  const togglePlayback = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => setError('Impossibile avviare la riproduzione. Premi play per riprovare.'))
    else video.pause()
  }, [])

  useEffect(() => {
    const handler = () => togglePlayback()
    window.addEventListener('iptv:toggle-play', handler)
    return () => window.removeEventListener('iptv:toggle-play', handler)
  }, [togglePlayback])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !channel) return
    if (androidNative) return
    let disposed = false
    let shakaPlayer: shaka.Player | null = null
    let mpegtsPlayer: MpegtsPlayer | null = null

    setPlaying(false)
    setLoading(true)
    setError('')
    setLevels([])
    setAudioTracks([])
    setCurrentLevel(-1)
    setAudioTrack(0)
    setSubtitles([])
    setSubtitleIndex(-1)
    setWebFallbackUrl(null)
    const streamUserAgent = channel.userAgent || forcedUserAgent(channel.url)
    let streamReferrer = channel.referrer
    const streamHeaders: Record<string, string> = {}
    const setStreamHeader = (name: string, value: string) => {
      const existing = Object.keys(streamHeaders).find((key) => key.toLowerCase() === name.toLowerCase())
      if (existing) delete streamHeaders[existing]
      streamHeaders[name] = value
    }
    for (const [name, value] of Object.entries(channel.headers || {})) setStreamHeader(name, value)

    const fail = (message: string) => {
      if (disposed) return
      setLoading(false)
      setError(message)
    }

    const syncAudioTracks = () => {
      if (disposed || !shakaPlayer) return
      const tracks = shakaPlayer.getAudioTracks()
      setAudioTracks(tracks.map((track) => ({
        name: track.label || track.language || undefined,
        lang: track.language || undefined,
      })))
      const active = tracks.findIndex((track) => track.active)
      if (active >= 0) setAudioTrack(active)
    }

    const syncTextTracks = () => {
      if (disposed) return
      if (shakaPlayer) {
        const tracks = shakaPlayer.getTextTracks()
        setSubtitles(tracks.map((track, index) => ({
          index,
          label: track.label || track.language || `Sottotitoli ${index + 1}`,
        })))
        const active = tracks.findIndex((track) => track.active)
        setSubtitleIndex(active)
        return
      }
      const nativeTracks = Array.from(video.textTracks)
      setSubtitles(nativeTracks.map((track, index) => ({
        index,
        label: track.label || track.language || `Sottotitoli ${index + 1}`,
      })))
      const showing = nativeTracks.findIndex((track) => track.mode === 'showing')
      setSubtitleIndex(showing)
    }

    const handleNativeTracks = () => syncTextTracks()
    video.textTracks.addEventListener('addtrack', handleNativeTracks)
    video.textTracks.addEventListener('change', handleNativeTracks)
    video.addEventListener('loadedmetadata', handleNativeTracks)

    const syncVariantTracks = () => {
      if (disposed || !shakaPlayer) return
      const tracks = shakaPlayer.getVariantTracks()
      const seen = new Set<string>()
      const nextLevels: QualityLevel[] = []
      for (const track of tracks) {
        const width = track.width || 0
        const height = track.height || 0
        const bitrate = track.videoBandwidth || track.bandwidth
        const key = `${width}x${height}:${bitrate}`
        if (seen.has(key)) continue
        seen.add(key)
        nextLevels.push({ index: 0, width, height, bitrate })
      }
      nextLevels.sort((a, b) => (a.height - b.height) || (a.bitrate - b.bitrate))
      nextLevels.forEach((level, index) => { level.index = index })
      setLevels(nextLevels)
      if (shakaPlayer.getConfiguration().abr.enabled) {
        setCurrentLevel(-1)
      } else {
        const active = tracks.find((track) => track.active)
        const activeIndex = active
          ? nextLevels.findIndex((level) => level.width === (active.width || 0)
            && level.height === (active.height || 0)
            && level.bitrate === (active.videoBandwidth || active.bandwidth))
          : -1
        setCurrentLevel(activeIndex)
      }
      syncAudioTracks()
    }

    const startShaka = async (url: string, mimeType: string, clearKeys: Record<string, string>) => {
      try {
        const imported = await import('shaka-player')
        if (disposed) return
        const shakaModule = (imported.default || imported) as {
          Player: new () => shaka.Player
          polyfill?: { installAll?: () => void }
        }
        shakaModule.polyfill?.installAll?.()
        const player = new shakaModule.Player()
        shakaPlayer = player
        shakaRef.current = player
        await player.attach(video)
        if (disposed) return
        player.configure({
          ...(Object.keys(clearKeys).length > 0 ? { drm: { clearKeys } } : {}),
        })
        player.addEventListener('error', (event) => {
          if (disposed) return
          const detail = (event as ShakaErrorEvent).detail
          console.error('Shaka playback error', JSON.stringify({
            category: detail?.category,
            code: detail?.code,
            message: detail?.message,
            data: detail?.data,
          }))
          fail(shakaErrorMessage(detail))
        })
        const handleTrackChange = () => { syncVariantTracks() }
        const handleAudioChange = () => { syncAudioTracks() }
        const handleTextChange = () => { syncTextTracks() }
        player.addEventListener('trackschanged', handleTrackChange)
        player.addEventListener('variantchanged', handleTrackChange)
        player.addEventListener('adaptation', handleTrackChange)
        player.addEventListener('abrstatuschanged', handleTrackChange)
        player.addEventListener('audiotrackschanged', handleAudioChange)
        player.addEventListener('audiotrackchanged', handleAudioChange)
        player.addEventListener('texttrackchanged', handleTextChange)
        let liveEdgeApplied = false
        const seekLiveEdge = () => {
          if (liveEdgeApplied || !player.isLive()) return
          try {
            const range = player.seekRange()
            if (!range || !Number.isFinite(range.end) || range.end <= 0) return
            liveEdgeApplied = true
            const target = Math.max(range.start, range.end - 2)
            if (Math.abs(video.currentTime - target) > 8) video.currentTime = target
          } catch {
            // Il live edge non è ancora disponibile: riproverà al prossimo evento.
          }
        }
        player.addEventListener('loaded', seekLiveEdge)
        player.addEventListener('streaming', seekLiveEdge)
        await player.load(url, undefined, mimeType)
        if (disposed) return
        seekLiveEdge()
        syncVariantTracks()
        syncTextTracks()
        setLoading(false)
        void video.play().catch(() => setPlaying(false))
      } catch (reason) {
        console.error('Shaka playback error', reason)
        fail(shakaErrorMessage(reason))
      }
    }

    const startNative = (url: string) => {
      video.src = url
      void video.play().catch(() => setPlaying(false))
      setLoading(false)
    }

    const startMpegts = async (url: string) => {
      try {
        const module = await import('mpegts.js')
        if (disposed) return
        const engine = ((module as unknown as { default?: MpegtsEngine }).default || module) as unknown as MpegtsEngine
        if (!engine.isSupported()) {
          fail('Questo ambiente non supporta la riproduzione MPEG-TS.')
          return
        }
        const player = engine.createPlayer({
          type: 'mpegts',
          isLive: true,
          cors: true,
          url,
        }, {
          enableWorker: true,
          lazyLoad: false,
          stashInitialSize: 128,
        })
        mpegtsPlayer = player
        mpegtsRef.current = player
        player.on(engine.Events.ERROR, (_type, detail, info) => {
          const errorInfo = info && typeof info === 'object' ? info as { code?: number; msg?: string } : null
          const detailText = [detail, errorInfo?.code, errorInfo?.msg].filter(Boolean).join(' · ')
          console.error('MPEG-TS playback error', detailText, info)
          fail(`Errore MPEG-TS${detailText ? `: ${detailText}` : ''}. Il canale potrebbe essere offline o non compatibile.`)
        })
        player.attachMediaElement(video)
        player.load()
        Promise.resolve(player.play()).catch(() => setPlaying(false))
      } catch (reason) {
        fail(`Impossibile avviare il player MPEG-TS: ${reason instanceof Error ? reason.message : 'errore sconosciuto'}`)
      }
    }

    const start = async () => {
      let format = channel.manifestType || detectStreamFormat(channel.url)
      let playbackUrl = channel.url
      if (format === 'unknown' || format === 'html') {
        const probe = await cachedProbe(channel.url, { userAgent: streamUserAgent, referrer: streamReferrer, headers: streamHeaders })
        if (disposed) return
        format = probe.format
        if (probe.finalUrl) playbackUrl = probe.finalUrl
        if (probe.referrer) streamReferrer = probe.referrer
        if (format === 'html') {
          setLoading(false)
          setWebFallbackUrl(playbackUrl)
          return
        }
        if (format === 'unknown' || format === 'unsupported') {
          fail(probe.error || 'Il formato di questo flusso non è riconosciuto.')
          return
        }
      }

      if (streamUserAgent) setStreamHeader('User-Agent', streamUserAgent)
      if (streamReferrer) setStreamHeader('Referer', streamReferrer)
      await window.iptv.setStreamHeaders(playbackUrl, streamHeaders)

      if ((window.iptv.platform || 'desktop') === 'ios') {
        if (format === 'hls' || format === 'native') {
          video.src = playbackUrl
          void video.play().catch(() => setPlaying(false))
          setLoading(false)
          return
        }
        fail('Su iOS sono supportati solo flussi HLS.')
        return
      }

      const clearKeys: Record<string, string> = { ...(channel.clearKeys || {}) }
      if (channel.clearKey) clearKeys[channel.clearKey.keyId] = channel.clearKey.key

      if (format === 'dash' || format === 'hls') {
        const mimeType = format === 'dash' ? 'application/dash+xml' : 'application/x-mpegurl'
        await startShaka(playbackUrl, mimeType, clearKeys)
      } else if (format === 'mpegts') {
        await startMpegts(playbackUrl)
      } else if (format === 'native') {
        startNative(playbackUrl)
      } else {
        fail('Questo formato video non è supportato dal player.')
      }
    }

    void start()

    return () => {
      disposed = true
      video.textTracks.removeEventListener('addtrack', handleNativeTracks)
      video.textTracks.removeEventListener('change', handleNativeTracks)
      video.removeEventListener('loadedmetadata', handleNativeTracks)
      if (shakaPlayer) void shakaPlayer.destroy()
      shakaRef.current = null
      if (mpegtsPlayer) {
        mpegtsPlayer.pause()
        mpegtsPlayer.unload()
        mpegtsPlayer.detachMediaElement()
        mpegtsPlayer.destroy()
      }
      mpegtsRef.current = null
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [androidNative, channel, attempt])

  useEffect(() => {
    if (!videoRef.current) return
    videoRef.current.volume = volume
    videoRef.current.muted = muted
  }, [muted, volume])

  useEffect(() => {
    const host = webviewHostRef.current
    if (!webFallbackUrl || !host) return
    const webview = document.createElement('webview')
    webview.setAttribute('src', webFallbackUrl)
    webview.setAttribute('webpreferences', 'contextIsolation=yes,nodeIntegration=no,sandbox=yes')
    webview.setAttribute('allowpopups', 'false')
    webview.className = 'web-fallback-view'
    host.replaceChildren(webview)
    return () => webview.remove()
  }, [webFallbackUrl])

  const changeQuality = (value: number) => {
    const player = shakaRef.current
    if (!player) return
    if (value < 0) {
      player.configure({ abr: { enabled: true } })
      setCurrentLevel(-1)
      return
    }
    const level = levels.find((item) => item.index === value)
    if (!level) return
    const activeAudio = player.getAudioTracks().find((track) => track.active)
    const candidates = player.getVariantTracks().filter((track) => (track.width || 0) === level.width
      && (track.height || 0) === level.height
      && (track.videoBandwidth || track.bandwidth) === level.bitrate)
    const track = candidates.find((item) => item.audioId === activeAudio?.id) || candidates[0]
    if (!track) return
    player.configure({ abr: { enabled: false } })
    player.selectVariantTrack(track, true)
    setCurrentLevel(value)
  }

  const changeAudio = (value: number) => {
    const player = shakaRef.current
    if (!player) return
    const track = player.getAudioTracks()[value]
    if (!track) return
    player.selectAudioTrack(track)
    setAudioTrack(value)
  }

  const changeSubtitle = (value: number) => {
    const player = shakaRef.current
    if (player) {
      const tracks = player.getTextTracks()
      if (value < 0) {
        player.selectTextTrack(null)
      } else {
        const track = tracks[value]
        if (track) player.selectTextTrack(track)
      }
    } else {
      const video = videoRef.current
      if (!video) return
      Array.from(video.textTracks).forEach((track, index) => {
        track.mode = index === value ? 'showing' : 'disabled'
      })
    }
    setSubtitleIndex(value)
  }

  const togglePip = async () => {
    const video = videoRef.current
    if (!video || !document.pictureInPictureEnabled) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await video.requestPictureInPicture()
    } catch {
      // Il picture-in-picture può essere negato dal sistema: nessuna azione.
    }
  }

  const toggleFullscreen = useCallback(async () => {
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if ((window.iptv.platform || 'desktop') === 'ios' && video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen()
      return
    }
    if (document.fullscreenElement || fullscreenMode === 'element') {
      await exitPlayerFullscreen(fullscreenMode)
      fullscreenActiveRef.current = false
      setFullscreenMode('none')
      setIsFullscreen(false)
      return
    }
    if (fullscreenMode === 'window') {
      await exitPlayerFullscreen('window')
      fullscreenActiveRef.current = false
      setFullscreenMode('none')
      setIsFullscreen(false)
      return
    }
    const stage = stageRef.current
    if (!stage) return
    const mode = await enterPlayerFullscreen(stage)
    fullscreenActiveRef.current = true
    setFullscreenMode(mode)
    setIsFullscreen(true)
    showControls()
  }, [fullscreenMode, showControls])

  useEffect(() => {
    const sync = () => {
      const active = Boolean(document.fullscreenElement)
      fullscreenActiveRef.current = active
      setIsFullscreen(active)
      setFullscreenMode((current) => (active ? 'element' : current === 'element' ? 'none' : current))
      if (active) showControls()
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [showControls])

  useEffect(() => {
    const unsubscribe = window.iptv.onWindowFullscreenChange?.((value) => {
      fullscreenActiveRef.current = value
      setIsFullscreen(value)
      setFullscreenMode(value ? 'window' : 'none')
      if (value) showControls()
    })
    return () => unsubscribe?.()
  }, [showControls])

  useEffect(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    if (!isFullscreen || !playing || loading || error) {
      setControlsVisible(true)
      return
    }
    hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3000)
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    }
  }, [playing, loading, error, isFullscreen])

  useEffect(() => {
    if (!isFullscreen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [isFullscreen])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!channel) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (event.key === 'Escape' && fullscreenMode === 'window') {
        event.preventDefault()
        void exitPlayerFullscreen('window')
        fullscreenActiveRef.current = false
        setFullscreenMode('none')
        setIsFullscreen(false)
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        showControls()
        togglePlayback()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        showControls()
        onPrevious()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        showControls()
        onNext()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        showControls()
        setVolume((value) => Math.min(1, Number((value + 0.05).toFixed(2))))
        setMuted(false)
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        showControls()
        setVolume((value) => Math.max(0, Number((value - 0.05).toFixed(2))))
        setMuted(false)
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault()
        showControls()
        setMuted((value) => !value)
      } else if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        void toggleFullscreen()
      } else if (event.key.toLowerCase() === 'p') {
        event.preventDefault()
        void togglePip()
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault()
        setAttempt((value) => value + 1)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [channel, fullscreenMode, onNext, onPrevious, showControls, toggleFullscreen, togglePlayback])

  const openNativeLive = useCallback(async () => {
    if (!channel || !window.iptv.nativePlayerOpen) return
    setNativeError('')
    const result = await window.iptv.nativePlayerOpen({
      url: channel.url,
      title: channel.name,
      isLive: true,
      headers: channel.headers,
      userAgent: channel.userAgent,
      referer: channel.referrer,
    }).catch(() => ({ ok: false, error: 'Player nativo non disponibile' }))
    if (!result.ok) setNativeError(result.error || 'Player nativo non disponibile')
  }, [channel])

  const current = currentProgramme(programmes, now)
  const next = nextProgramme(programmes, now)
  const currentStart = current ? Date.parse(current.start) : 0
  const currentStop = current ? Date.parse(current.stop) : 0
  const nowPlayingPercent = current && currentStop > currentStart
    ? Math.min(100, Math.max(0, ((now - currentStart) / (currentStop - currentStart)) * 100))
    : 0

  if (!channel) {
    return (
      <section className="player-card player-card--empty">
        <div className="welcome-glow" aria-hidden="true" />
        <div className="player-welcome">
          <span className="welcome-visual"><span className="welcome-orbit" /><Radio size={44} /></span>
          <span className="eyebrow">IL TUO SPAZIO TV</span>
          <h1>La TV che ami,<br /><em>tutta in un posto.</em></h1>
          <p>{hasChannels
            ? 'Scegli un canale dal rail qui accanto e premi play. La guida TV è già pronta.'
            : 'Importa la tua lista M3U per iniziare: dirette, film, serie, EPG e preferiti sincronizzati nel tuo account.'}</p>
          {!hasChannels && (
            <button className="button button--primary welcome-cta" onClick={onAddPlaylist}>
              <Plus size={18} />Importa la tua prima playlist
            </button>
          )}
          <div className="welcome-features"><span>HLS</span><span>DASH</span><span>MPEG-TS</span><span>ClearKey</span><span>EPG XMLTV</span></div>
        </div>
      </section>
    )
  }

  if (androidNative) {
    return (
      <section className="player-column">
        <div className="player-card">
          <div className="player-heading">
            <div className="player-channel">
              <ChannelLogo name={channel.name} src={channel.logo} />
              <div><h1>{channel.name}</h1><p>{channel.group}</p></div>
            </div>
            <div className="player-heading-actions">
              <span className="live-badge"><span />DIRETTA</span>
              <button className={`icon-button ${favorite ? 'is-favorite' : ''}`} onClick={() => onToggleFavorite(channel.id)} aria-label={favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'} title={favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}><Star size={18} fill={favorite ? 'currentColor' : 'none'} /></button>
            </div>
          </div>
          <div className="native-live-stage">
            <div className="native-live-overlay">
              <Radio size={40} />
              <strong>{channel.name}</strong>
              <p>{channel.group}</p>
              <button className="button button--primary" onClick={() => void openNativeLive()}>
                <Play size={17} fill="currentColor" />Guarda in diretta
              </button>
              {nativeError && <span className="form-error">{nativeError}</span>}
            </div>
          </div>
        </div>

        {(current || next) && (
          <div className="now-next">
            {current && <div className="programme-current"><span className="programme-time">{formatTime(current.start)}</span><div><small>IN ONDA ORA</small><strong>{current.title}</strong>{current.description && <p>{current.description}</p>}</div></div>}
            {next && <div className="programme-next"><span className="programme-time">{formatTime(next.start)}</span><div><small>A SEGUIRE</small><strong>{next.title}</strong></div></div>}
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="player-column">
      <div className="player-card" ref={playerRef}>
        <div className="player-heading">
          <div className="player-channel">
            <ChannelLogo name={channel.name} src={channel.logo} />
            <div>
              <h1>{channel.name}</h1>
              <p>{channel.group}{current ? ` · ${current.title}` : ''}</p>
            </div>
          </div>
          <div className="player-heading-actions">
            <span className="live-badge"><span />{loading ? 'CONNESSIONE' : 'DIRETTA'}</span>
            <button className={`icon-button ${favorite ? 'is-favorite' : ''}`} onClick={() => onToggleFavorite(channel.id)} aria-label={favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'} title={favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}><Star size={18} fill={favorite ? 'currentColor' : 'none'} /></button>
          </div>
        </div>

        {current && (
          <div className="player-progress" title={`${current.title} · ${formatTime(current.start)}–${formatTime(current.stop)}`}>
            <span style={{ width: `${nowPlayingPercent}%` }} />
          </div>
        )}

        <div
          className={`video-stage ${isFullscreen ? 'is-fullscreen' : ''} ${fullscreenMode === 'window' ? 'is-window-fullscreen' : ''} ${controlsVisible ? 'controls-visible' : 'controls-hidden'}`}
          ref={stageRef}
          onDoubleClick={() => void toggleFullscreen()}
          onPointerMove={() => showControls()}
          onPointerDown={() => showControls(false)}
          onPointerLeave={() => { if (playing) setControlsVisible(false) }}
        >
          <video
            ref={videoRef}
            playsInline
            autoPlay
            onClick={() => { showControls(); togglePlayback() }}
            onPlay={() => { setPlaying(true); setLoading(false) }}
            onPause={() => { setPlaying(false); setControlsVisible(true) }}
            onWaiting={() => setLoading(true)}
            onPlaying={() => { setPlaying(true); setLoading(false); setError('') }}
            onLoadedMetadata={() => {
              const video = videoRef.current
              if (video?.videoWidth && video?.videoHeight) setResolution(`${video.videoWidth}×${video.videoHeight}`)
            }}
          >
            {channel.subtitles?.map((track) => (
              <track
                key={track.url}
                kind="subtitles"
                src={track.url}
                label={track.label || 'Sottotitoli'}
                srcLang={track.language}
              />
            ))}
          </video>
          {webFallbackUrl && <div className="web-fallback" ref={webviewHostRef} />}
          {loading && !error && !webFallbackUrl && <div className="video-overlay"><LoaderCircle className="spin" size={36} /><span>Connessione al canale…</span></div>}
          {!playing && !loading && !error && !webFallbackUrl && <button className="center-play" onClick={togglePlayback} aria-label="Riproduci"><Play size={34} fill="currentColor" /></button>}
          {error && (
            <div className="video-overlay video-error">
              <CircleAlert size={38} />
              <strong>Riproduzione non disponibile</strong>
              <p>{error}</p>
              <button className="button button--primary" onClick={() => setAttempt((value) => value + 1)}><RotateCcw size={16} />Riprova</button>
            </div>
          )}

          {isFullscreen && (
            <div className="stage-topbar">
              <div className="stage-channel">
                <ChannelLogo name={channel.name} src={channel.logo} size="small" />
                <div>
                  <strong>{channel.name}</strong>
                  <span>{channel.group}{current ? ` · ${current.title}` : ''}</span>
                </div>
              </div>
              <div className="stage-topbar-actions">
                <span className="live-badge"><span />DIRETTA</span>
                <button className="icon-button" onClick={() => void toggleFullscreen()} aria-label="Esci da schermo intero" title="Esci (Esc)"><Minimize size={18} /></button>
              </div>
            </div>
          )}

          {webFallbackUrl && (
            <div className="web-fallback-bar">
              <span><Globe2 size={14} />Contenuto web</span>
              <button onClick={() => void toggleFullscreen()} aria-label="Schermo intero"><Maximize size={17} /></button>
            </div>
          )}
          {!webFallbackUrl && <div className="video-controls">
            <button className="vc-play" onClick={togglePlayback} aria-label={playing ? 'Pausa' : 'Play'}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
            <div className="transport-buttons"><button onClick={onPrevious} aria-label="Canale precedente" title="Canale precedente (←)"><SkipBack size={18} /></button><button onClick={onNext} aria-label="Canale successivo" title="Canale successivo (→)"><SkipForward size={18} /></button></div>
            <div className="volume-control">
              <button onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Riattiva audio' : 'Disattiva audio'}>{muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
              <input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={(event) => { setVolume(Number(event.target.value)); setMuted(false) }} />
            </div>
            <span className="player-live-label"><span />LIVE</span>
            {resolution && <span className="vc-badge">{resolution}</span>}
            <div className="vc-spacer" />
            <div className="player-selectors">
              {subtitles.length > 0 && (
                <select aria-label="Sottotitoli" value={subtitleIndex} onChange={(event) => changeSubtitle(Number(event.target.value))}>
                  <option value={-1}>Sottotitoli off</option>
                  {subtitles.map((item) => <option value={item.index} key={item.index}>{item.label}</option>)}
                </select>
              )}
              {levels.length > 1 && <select aria-label="Qualità video" value={currentLevel} onChange={(event) => changeQuality(Number(event.target.value))}><option value={-1}>Auto</option>{levels.map((level) => <option value={level.index} key={level.index}>{level.height ? `${level.height}p` : `${Math.round(level.bitrate / 1000)} kbps`}</option>)}</select>}
              {audioTracks.length > 1 && <select aria-label="Traccia audio" value={audioTrack} onChange={(event) => changeAudio(Number(event.target.value))}>{audioTracks.map((track, index) => <option value={index} key={index}>{track.name || track.lang || `Audio ${index + 1}`}</option>)}</select>}
            </div>
            <button onClick={() => setAttempt((value) => value + 1)} aria-label="Ricarica flusso" title="Ricarica flusso (R)"><RotateCcw size={17} /></button>
            {document.pictureInPictureEnabled && <button onClick={() => void togglePip()} aria-label="Finestra flottante" title="Finestra flottante (P)"><PictureInPicture2 size={18} /></button>}
            <button onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? 'Esci da schermo intero' : 'Schermo intero'} title="Schermo intero (F)">{isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}</button>
          </div>}
        </div>
      </div>

      {(current || next) && (
        <div className="now-next">
          {current && <div className="programme-current"><span className="programme-time">{formatTime(current.start)}</span><div><small>IN ONDA ORA</small><strong>{current.title}</strong>{current.description && <p>{current.description}</p>}</div></div>}
          {next && <div className="programme-next"><span className="programme-time">{formatTime(next.start)}</span><div><small>A SEGUIRE</small><strong>{next.title}</strong></div></div>}
        </div>
      )}
    </section>
  )
}
