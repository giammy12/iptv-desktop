import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays,
  Check,
  CircleAlert,
  LayoutList,
  Library,
  LoaderCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Star,
  Tv,
  X,
} from 'lucide-react'
import type { AppData, Channel, EpgSource, MediaFavorite, MediaType, NewEpgInput, NewPlaylistInput, Playlist, ProgressMap, User } from './types'
import { parseM3u, parseM3uEpgUrls } from './lib/m3u'
import { epgKey, groupProgrammes, parseXmltv } from './lib/epg'
import { createId, emptyData, normalizeData, normalizeProgress } from './lib/storage'
import { continueWatching, progressKey } from './lib/progress'
import { isPlaylistRefreshDue } from './lib/refresh'
import { Sidebar, type AppMode, type LibraryView } from './components/Sidebar'
import { AuthScreen } from './components/AuthScreen'
import { Player } from './components/Player'
import { ChannelShelf } from './components/ChannelShelf'
import { SourceDialog } from './components/SourceDialog'
import { GuideDialog } from './components/GuideDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { VodBrowse } from './components/vod/VodBrowse'
import { VodDetail } from './components/vod/VodDetail'
import { VodPlayer, type VodProgressPayload } from './components/vod/VodPlayer'
import { ContinueWatching } from './components/vod/ContinueWatching'
import { MediaFavorites } from './components/vod/MediaFavorites'
import { isAndroidTv } from './lib/tv'
import { TvApp } from './tv/TvApp'

type ModalName = 'playlist' | 'epg' | 'settings' | null
type Toast = { type: 'success' | 'error' | 'info'; message: string }
type VodRoute =
  | { name: 'browse' }
  | { name: 'detail'; mediaType: MediaType; id: number }
  | { name: 'play'; mediaType: MediaType; id: number; season?: number; episode?: number }

function defaultName(input: NewPlaylistInput | NewEpgInput): string {
  if (input.fileName) return input.fileName.replace(/\.[^.]+$/, '')
  if (input.url) {
    try { return new URL(input.url).hostname.replace(/^www\./, '') } catch { return 'Nuova sorgente' }
  }
  return 'Nuova sorgente'
}

function initialMode(): AppMode {
  return localStorage.getItem('iptv-mode') === 'vod' ? 'vod' : 'iptv'
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [data, setData] = useState<AppData>({ ...emptyData })
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [progress, setProgress] = useState<ProgressMap>({})
  const [mediaFavorites, setMediaFavorites] = useState<MediaFavorite[]>([])
  const [tmdbConfigured, setTmdbConfigured] = useState(true)
  const [mode, setMode] = useState<AppMode>(initialMode)
  const [view, setView] = useState<LibraryView>(() => (initialMode() === 'vod' ? 'movies' : 'all'))
  const [vodRoute, setVodRoute] = useState<VodRoute>({ name: 'browse' })
  const [activePlaylistId, setActivePlaylistId] = useState('all')
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [now, setNow] = useState(Date.now())
  const [modal, setModal] = useState<ModalName>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const progressRef = useRef<ProgressMap>({})
  const mediaFavoritesRef = useRef<MediaFavorite[]>([])
  const zapRef = useRef('')
  const zapTimerRef = useRef<number | null>(null)
  const epgSyncRef = useRef(false)
  const dataRef = useRef(data)
  const refreshPlaylistRef = useRef<(playlist: Playlist, options?: { silent?: boolean }) => Promise<void>>(async () => {})
  const refreshingPlaylists = useRef(new Set<string>())

  const notify = useCallback((message: string, type: Toast['type'] = 'success') => {
    setToast({ message, type })
  }, [])

  useEffect(() => {
    let active = true
    window.iptv.authRestore()
      .then((result) => { if (active && result.ok && result.user) setUser(result.user) })
      .catch(() => {})
      .finally(() => { if (active) setAuthChecked(true) })
    window.iptv.getSettings()
      .then((settings) => { if (active) setTmdbConfigured(settings.tmdbConfigured) })
      .catch(() => { if (active) setTmdbConfigured(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!user) return
    let active = true
    setLoaded(false)
    setLoadError('')
    Promise.all([window.iptv.loadData(), window.iptv.loadProgress(), window.iptv.loadMediaFavorites()])
      .then(([dataResult, progressResult, favoritesResult]) => {
        if (!active) return
        if (dataResult.ok) {
          const normalized = normalizeData(dataResult.data)
          setData(normalized)
          setSelectedChannelId(normalized.channels[0]?.id || null)
        } else {
          setData({ ...emptyData })
          if (dataResult.error !== 'unauthorized') setLoadError('Impossibile caricare i dati dell’account.')
        }
        if (progressResult.ok) {
          const normalized = normalizeProgress(progressResult.progress)
          progressRef.current = normalized
          setProgress(normalized)
        }
        if (favoritesResult.ok) {
          mediaFavoritesRef.current = favoritesResult.items
          setMediaFavorites(favoritesResult.items)
        }
        setLoaded(true)
      })
      .catch(() => {
        if (!active) return
        setLoadError('Impossibile caricare i dati dell’account.')
        setLoaded(true)
      })
    return () => { active = false }
  }, [user])

  useEffect(() => {
    dataRef.current = data
  }, [data])

  useEffect(() => {
    if (!loaded || !user) return
    const timer = window.setTimeout(() => {
      window.iptv.saveData(data)
        .then((result) => { if (!result.ok) notify('Salvataggio sul database non riuscito', 'error') })
        .catch(() => notify('Salvataggio sul database non riuscito', 'error'))
    }, 700)
    return () => window.clearTimeout(timer)
  }, [data, loaded, user, notify])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    setSelectedChannelId((current) => data.channels.some((channel) => channel.id === current) ? current : data.channels[0]?.id || null)
  }, [data.channels])

  const isVodMode = mode === 'vod'
  const isBrowseView = view === 'movies' || view === 'series'

  const favorites = useMemo(() => new Set(data.favorites), [data.favorites])
  const filteredChannels = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('it')
    return data.channels.filter((channel) => {
      if (activePlaylistId !== 'all' && channel.playlistId !== activePlaylistId) return false
      if (view === 'favorites' && !favorites.has(channel.id)) return false
      if (normalized && !`${channel.name} ${channel.group} ${channel.tvgId || ''}`.toLocaleLowerCase('it').includes(normalized)) return false
      return true
    })
  }, [activePlaylistId, data.channels, favorites, query, view])

  const selectedChannel = data.channels.find((channel) => channel.id === selectedChannelId)
  const activeEpg = data.epgSources.find((source) => source.id === data.activeEpgId)
  const programmesByChannel = useMemo(() => groupProgrammes(activeEpg?.programmes || []), [activeEpg])
  const selectedProgrammes = selectedChannel ? programmesByChannel.get(epgKey(selectedChannel)) : undefined
  const activePlaylist = data.playlists.find((playlist) => playlist.id === activePlaylistId)

  const continueCount = useMemo(
    () => continueWatching(progress, 'movie').length + continueWatching(progress, 'tv').length,
    [progress],
  )

  const isMediaFavorite = useCallback(
    (mediaType: MediaType, id: number) => mediaFavorites.some((item) => item.mediaType === mediaType && item.id === id),
    [mediaFavorites],
  )

  const toggleMediaFavorite = useCallback((media: { mediaType: MediaType; id: number; title: string; poster?: string; year?: string }) => {
    const current = mediaFavoritesRef.current
    const exists = current.some((item) => item.mediaType === media.mediaType && item.id === media.id)
    const next = exists
      ? current.filter((item) => !(item.mediaType === media.mediaType && item.id === media.id))
      : [{ ...media, createdAt: new Date().toISOString() }, ...current]
    mediaFavoritesRef.current = next
    setMediaFavorites(next)
    void window.iptv.saveMediaFavorites(next).catch(() => notify('Impossibile salvare i preferiti', 'error'))
    notify(exists ? 'Rimosso dai preferiti' : 'Aggiunto ai preferiti', 'info')
  }, [notify])

  const toggleFavorite = useCallback((id: string) => {
    setData((current) => ({
      ...current,
      favorites: current.favorites.includes(id) ? current.favorites.filter((favorite) => favorite !== id) : [...current.favorites, id],
    }))
  }, [])

  const moveChannel = useCallback((direction: number) => {
    if (filteredChannels.length === 0) return
    const currentIndex = filteredChannels.findIndex((channel) => channel.id === selectedChannelId)
    const nextIndex = (currentIndex + direction + filteredChannels.length) % filteredChannels.length
    setSelectedChannelId(filteredChannels[nextIndex].id)
  }, [filteredChannels, selectedChannelId])

  const updateVodProgress = useCallback((payload: VodProgressPayload) => {
    if (payload.position <= 0) return
    const key = progressKey(payload.mediaType, payload.tmdbId, payload.season, payload.episode)
    const next: ProgressMap = {
      ...progressRef.current,
      [key]: {
        position: payload.position,
        duration: payload.duration,
        updatedAt: new Date().toISOString(),
        title: payload.title,
        poster: payload.poster,
        mediaType: payload.mediaType,
        season: payload.season,
        episode: payload.episode,
        tmdbId: payload.tmdbId,
      },
    }
    progressRef.current = next
    setProgress(next)
    void window.iptv.saveProgress(next).catch(() => {})
  }, [])

  const openMedia = useCallback((mediaType: MediaType, id: number) => {
    setVodRoute({ name: 'detail', mediaType, id })
  }, [])

  const playMedia = useCallback((mediaType: MediaType, id: number, season?: number, episode?: number) => {
    setVodRoute({ name: 'play', mediaType, id, season, episode })
  }, [])

  const changeView = useCallback((nextView: LibraryView) => {
    setView(nextView)
    setVodRoute({ name: 'browse' })
    setQuery('')
    setSidebarOpen(false)
  }, [])

  const switchMode = useCallback((nextMode: AppMode) => {
    setMode(nextMode)
    localStorage.setItem('iptv-mode', nextMode)
    setView(nextMode === 'iptv' ? 'all' : 'movies')
    setVodRoute({ name: 'browse' })
    setQuery('')
    setSidebarOpen(false)
  }, [])

  const handleAuthenticated = useCallback((nextUser: User) => {
    setUser(nextUser)
    setView(mode === 'iptv' ? 'all' : 'movies')
    setVodRoute({ name: 'browse' })
    setQuery('')
    setLoaded(false)
  }, [mode])

  const handleLogout = useCallback(async () => {
    try { await window.iptv.authLogout() } catch {}
    progressRef.current = {}
    mediaFavoritesRef.current = []
    setUser(null)
    setData({ ...emptyData })
    setProgress({})
    setMediaFavorites([])
    setSelectedChannelId(null)
    setActivePlaylistId('all')
    setLoaded(false)
    setLoadError('')
    setView(mode === 'iptv' ? 'all' : 'movies')
    setVodRoute({ name: 'browse' })
    setQuery('')
  }, [mode])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (isAndroidTv()) return
      const target = event.target as HTMLElement | null
      const editing = target?.closest('input, textarea, select, [contenteditable="true"]')
      if (!isVodMode && document.documentElement.classList.contains('tv') && !editing && !modal && !guideOpen && /^[0-9]$/.test(event.key)) {
        event.preventDefault()
        zapRef.current = (zapRef.current + event.key).slice(-3)
        const channelNumber = Number(zapRef.current)
        notify(`Vai al canale ${channelNumber}`, 'info')
        if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current)
        zapTimerRef.current = window.setTimeout(() => {
          const channel = filteredChannels[channelNumber - 1]
          if (channel) setSelectedChannelId(channel.id)
          zapRef.current = ''
        }, 1400)
        return
      }
      if (event.key === '/' && !editing && !modal && !guideOpen) {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (!isVodMode && event.altKey && event.key === 'ArrowRight') {
        event.preventDefault()
        moveChannel(1)
      }
      if (!isVodMode && event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault()
        moveChannel(-1)
      }
      if (!isVodMode && event.code === 'Space' && !editing && !modal && !guideOpen) {
        event.preventDefault()
        window.dispatchEvent(new Event('iptv:toggle-play'))
      }
      if (event.key === 'Escape') {
        setSidebarOpen(false)
        setGuideOpen(false)
        if (isVodMode) {
          setVodRoute((current) => {
            if (current.name === 'play') return { name: 'detail', mediaType: current.mediaType, id: current.id }
            if (current.name === 'detail') return { name: 'browse' }
            return current
          })
        }
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
      if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current)
    }
  }, [filteredChannels, guideOpen, isVodMode, modal, moveChannel, notify])

  useEffect(() => {
    const handleBack = (event: Event) => {
      if (isAndroidTv()) return
      if (modal) { setModal(null); event.preventDefault(); return }
      if (guideOpen) { setGuideOpen(false); event.preventDefault(); return }
      if (sidebarOpen) { setSidebarOpen(false); event.preventDefault(); return }
      if (isVodMode) {
        if (vodRoute.name === 'play') {
          setVodRoute({ name: 'detail', mediaType: vodRoute.mediaType, id: vodRoute.id })
          event.preventDefault()
          return
        }
        if (vodRoute.name === 'detail') {
          setVodRoute({ name: 'browse' })
          event.preventDefault()
        }
      }
    }
    window.addEventListener('iptv:back', handleBack)
    return () => window.removeEventListener('iptv:back', handleBack)
  }, [guideOpen, isVodMode, modal, sidebarOpen, vodRoute])

  useEffect(() => {
    if (!document.documentElement.classList.contains('tv')) return
    const timer = window.setTimeout(() => window.dispatchEvent(new Event('iptv:focus-first')), 250)
    return () => window.clearTimeout(timer)
  }, [loaded, mode, user, view, vodRoute.name])

  const fetchRemoteText = async (url: string): Promise<string> => {
    const response = await window.iptv.fetchText(url)
    if (!response.ok) throw new Error(response.error)
    return response.content
  }

  const getSourceText = async (input: NewPlaylistInput | NewEpgInput): Promise<string> => {
    if (input.type === 'url') return fetchRemoteText(input.url!)
    if (!input.content) throw new Error('Contenuto del file mancante')
    return input.content
  }

  const syncPlaylistEpg = async (content: string) => {
    const urls = parseM3uEpgUrls(content)
    if (urls.length === 0) return
    const known = new Set(data.epgSources.map((source) => source.url).filter(Boolean))
    const targets = urls.filter((url) => !known.has(url))
    if (targets.length === 0) return

    const added: EpgSource[] = []
    for (const url of targets.slice(0, 3)) {
      try {
        let text = await fetchRemoteText(url)
        if (text.charCodeAt(0) === 0x1f && text.charCodeAt(1) === 0x8b) {
          const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0) & 0xff)
          const stream = new Blob([bytes.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip'))
          text = await new Response(stream).text()
        }
        const programmes = parseXmltv(text)
        if (programmes.length === 0) continue
        const host = (() => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'playlist' } })()
        added.push({
          id: createId(),
          name: `EPG ${host}`,
          type: 'url',
          url,
          programmes,
          lastUpdated: new Date().toISOString(),
        })
      } catch {
        // Una sorgente EPG non raggiungibile non blocca le altre.
      }
    }
    if (added.length === 0) return
    setData((current) => {
      const already = new Set(current.epgSources.map((source) => source.url).filter(Boolean))
      const fresh = added.filter((source) => source.url && !already.has(source.url))
      if (fresh.length === 0) return current
      return {
        ...current,
        epgSources: [...current.epgSources, ...fresh],
        activeEpgId: current.activeEpgId || fresh[0].id,
      }
    })
    notify(`${added.length} guida${added.length === 1 ? '' : ' EPG'} importata dalla playlist`)
  }

  useEffect(() => {
    if (epgSyncRef.current || !user || data.epgSources.length > 0) return
    const playlist = data.playlists.find((item) => item.type === 'url' && item.url)
    if (!playlist?.url) return
    epgSyncRef.current = true
    const timer = window.setTimeout(() => {
      fetchRemoteText(playlist.url!)
        .then((content) => syncPlaylistEpg(content))
        .catch(() => {})
    }, 2500)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.epgSources.length, data.playlists, user])

  const addPlaylist = async (input: NewPlaylistInput) => {
    const id = createId()
    const content = await getSourceText(input)
    const channels = parseM3u(content, id, input.url)
    const playlist: Playlist = {
      id,
      name: input.name || defaultName(input),
      type: input.type,
      url: input.url,
      fileName: input.fileName,
      channelCount: channels.length,
      lastUpdated: new Date().toISOString(),
    }
    setData((current) => ({ ...current, playlists: [...current.playlists, playlist], channels: [...current.channels, ...channels] }))
    setSelectedChannelId(channels[0].id)
    setActivePlaylistId(id)
    setMode('iptv')
    localStorage.setItem('iptv-mode', 'iptv')
    setView('all')
    setVodRoute({ name: 'browse' })
    setQuery('')
    notify(`${channels.length.toLocaleString('it-IT')} canali caricati correttamente`)
    void syncPlaylistEpg(content)
  }

  const refreshPlaylist = async (playlist: Playlist, options: { silent?: boolean } = {}) => {
    if (!playlist.url || refreshingPlaylists.current.has(playlist.id)) return
    refreshingPlaylists.current.add(playlist.id)
    if (!options.silent) setRefreshing(true)
    setData((current) => ({
      ...current,
      playlists: current.playlists.map((item) => item.id === playlist.id
        ? { ...item, lastRefreshAttempt: new Date().toISOString() }
        : item),
    }))
    try {
      const content = await fetchRemoteText(playlist.url)
      if (!dataRef.current.playlists.some((item) => item.id === playlist.id)) return
      const channels = parseM3u(content, playlist.id, playlist.url)
      const ids = new Set(channels.map((channel) => channel.id))
      setData((current) => ({
        ...current,
        playlists: current.playlists.map((item) => item.id === playlist.id
          ? { ...item, channelCount: channels.length, lastUpdated: new Date().toISOString() }
          : item),
        channels: [...current.channels.filter((channel) => channel.playlistId !== playlist.id), ...channels],
        favorites: current.favorites.filter((id) => !current.channels.some((channel) => channel.id === id && channel.playlistId === playlist.id) || ids.has(id)),
      }))
      notify(
        options.silent ? `Playlist aggiornata automaticamente: ${playlist.name}` : 'Playlist aggiornata',
        options.silent ? 'info' : 'success',
      )
      void syncPlaylistEpg(content)
    } catch (error) {
      if (options.silent) {
        console.error('Automatic playlist refresh failed:', playlist.name, error)
      } else {
        notify(error instanceof Error ? error.message : 'Aggiornamento non riuscito', 'error')
      }
    } finally {
      refreshingPlaylists.current.delete(playlist.id)
      if (!options.silent) setRefreshing(false)
    }
  }
  refreshPlaylistRef.current = refreshPlaylist

  useEffect(() => {
    if (!loaded || !user) return
    let running = false
    const checkDuePlaylists = async () => {
      if (running) return
      running = true
      try {
        const due = dataRef.current.playlists.filter((playlist) => isPlaylistRefreshDue(playlist))
        for (const playlist of due) {
          await refreshPlaylistRef.current(playlist, { silent: true })
        }
      } finally {
        running = false
      }
    }
    const initialTimer = window.setTimeout(() => void checkDuePlaylists(), 5_000)
    const hourlyTimer = window.setInterval(() => void checkDuePlaylists(), 60 * 60 * 1000)
    const handleOnline = () => void checkDuePlaylists()
    const handleFocus = () => void checkDuePlaylists()
    window.addEventListener('online', handleOnline)
    window.addEventListener('focus', handleFocus)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(hourlyTimer)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('focus', handleFocus)
    }
  }, [loaded, user])

  const deletePlaylist = (playlist: Playlist) => {
    if (!window.confirm(`Eliminare “${playlist.name}” e i suoi canali dall’app?`)) return
    setData((current) => {
      const removed = new Set(current.channels.filter((channel) => channel.playlistId === playlist.id).map((channel) => channel.id))
      return {
        ...current,
        playlists: current.playlists.filter((item) => item.id !== playlist.id),
        channels: current.channels.filter((channel) => channel.playlistId !== playlist.id),
        favorites: current.favorites.filter((id) => !removed.has(id)),
      }
    })
    if (activePlaylistId === playlist.id) setActivePlaylistId('all')
    notify('Playlist eliminata', 'info')
  }

  const addEpg = async (input: NewEpgInput) => {
    const content = await getSourceText(input)
    const programmes = parseXmltv(content)
    const source: EpgSource = {
      id: createId(),
      name: input.name || defaultName(input),
      type: input.type,
      url: input.url,
      fileName: input.fileName,
      programmes,
      lastUpdated: new Date().toISOString(),
    }
    setData((current) => ({ ...current, epgSources: [...current.epgSources, source], activeEpgId: source.id }))
    notify(programmes.length > 0 ? `${programmes.length.toLocaleString('it-IT')} programmi caricati` : 'Guida caricata, ma non contiene programmi', programmes.length > 0 ? 'success' : 'info')
  }

  const refreshEpg = async () => {
    if (!activeEpg || activeEpg.type !== 'url' || refreshing) return
    setRefreshing(true)
    try {
      const content = await fetchRemoteText(activeEpg.url!)
      const programmes = parseXmltv(content)
      setData((current) => ({
        ...current,
        epgSources: current.epgSources.map((source) => source.id === activeEpg.id ? { ...source, programmes, lastUpdated: new Date().toISOString() } : source),
      }))
      notify('Guida EPG aggiornata')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Aggiornamento EPG non riuscito', 'error')
    } finally {
      setRefreshing(false)
    }
  }

  const deleteEpg = (id: string) => {
    const source = data.epgSources.find((item) => item.id === id)
    if (!source || !window.confirm(`Eliminare la guida “${source.name}”?`)) return
    setData((current) => {
      const sources = current.epgSources.filter((item) => item.id !== id)
      return { ...current, epgSources: sources, activeEpgId: current.activeEpgId === id ? sources[0]?.id || null : current.activeEpgId }
    })
    notify('Guida EPG eliminata', 'info')
  }

  const resetData = () => {
    const empty: AppData = { ...emptyData }
    progressRef.current = {}
    mediaFavoritesRef.current = []
    setData(empty)
    setProgress({})
    setMediaFavorites([])
    setSelectedChannelId(null)
    setActivePlaylistId('all')
    setView(mode === 'iptv' ? 'all' : 'movies')
    setVodRoute({ name: 'browse' })
    setQuery('')
    void window.iptv.saveData(empty)
    void window.iptv.saveProgress({})
    void window.iptv.saveMediaFavorites([])
    notify('Dati dell’account ripristinati', 'info')
  }

  const closeModal = () => {
    setModal(null)
    window.iptv.getSettings()
      .then((settings) => setTmdbConfigured(settings.tmdbConfigured))
      .catch(() => {})
  }

  if (!authChecked) {
    return <div className="app-loading"><span className="brand-mark"><Radio size={24} /></span><LoaderCircle className="spin" size={22} /><p>Avvio di IPTV Desktop…</p></div>
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />
  }

  if (!loaded) {
    return <div className="app-loading"><span className="brand-mark"><Radio size={24} /></span><LoaderCircle className="spin" size={22} /><p>Caricamento del tuo account…</p></div>
  }

  if (loadError) {
    return (
      <div className="app-loading">
        <CircleAlert size={34} />
        <h1>Dati non disponibili</h1>
        <p>{loadError}</p>
        <div className="app-loading-actions">
          <button className="button button--primary" onClick={() => window.location.reload()}>Riprova</button>
          <button className="button button--ghost" onClick={() => void handleLogout()}>Esci</button>
        </div>
      </div>
    )
  }

  if (isAndroidTv()) {
    return (
      <TvApp
        user={user}
        channels={data.channels}
        progress={progress}
        mediaFavorites={mediaFavorites}
        isMediaFavorite={isMediaFavorite}
        onToggleMediaFavorite={toggleMediaFavorite}
        onVodProgress={updateVodProgress}
        onAddPlaylistUrl={(url, name) => addPlaylist({ type: 'url', url, name: name || undefined })}
        onLogout={() => void handleLogout()}
      />
    )
  }

  const title = mode === 'vod'
    ? view === 'movies'
      ? 'Film'
      : view === 'series'
        ? 'Serie TV'
        : view === 'continue'
          ? 'Continua a guardare'
          : view === 'media-favorites'
            ? 'Preferiti'
            : 'On demand'
    : view === 'favorites'
      ? 'Preferiti'
      : activePlaylist?.name || 'Tutti i canali'

  const searchPlaceholder = mode === 'vod'
    ? view === 'series' ? 'Cerca una serie…' : 'Cerca un film…'
    : 'Cerca canali, gruppi…'
  const showSearch = mode === 'iptv' || isBrowseView
  const favoritesActive = (mode === 'iptv' && view === 'favorites') || (mode === 'vod' && view === 'media-favorites')
  const androidTv = isAndroidTv()

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <Sidebar
          data={data}
          mode={mode}
          user={user}
          open
          view={view}
          activePlaylistId={activePlaylistId}
          activeEpgId={data.activeEpgId}
          mediaFavoritesCount={mediaFavorites.length}
          continueCount={continueCount}
          onClose={() => setSidebarOpen(false)}
          onViewChange={(nextView) => { changeView(nextView); setSidebarOpen(false) }}
          onPlaylistChange={(id) => { setActivePlaylistId(id); setView('all'); setVodRoute({ name: 'browse' }); setSidebarOpen(false) }}
          onEpgChange={(id) => { setData((current) => ({ ...current, activeEpgId: id })); setSidebarOpen(false) }}
          onAddPlaylist={() => { setSidebarOpen(false); setModal('playlist') }}
          onAddEpg={() => { setSidebarOpen(false); setModal('epg') }}
          onRefreshPlaylist={(playlist) => void refreshPlaylist(playlist)}
          onDeletePlaylist={deletePlaylist}
          onDeleteEpg={deleteEpg}
          onSettings={() => { setSidebarOpen(false); setModal('settings') }}
          onLogout={() => void handleLogout()}
        />
      )}

      <div className="app-main">
        {androidTv ? (
          <header className={`tv-topbar ${isVodMode ? 'is-overlay' : ''}`}>
            <div className="tv-brand">
              <span className="tv-brand-mark"><Tv size={22} /></span>
              <strong>IPTV</strong>
            </div>
            <nav className="tv-nav" aria-label="Sezioni">
              <button className={mode === 'vod' && view === 'movies' ? 'is-active' : ''} onClick={() => { switchMode('vod'); changeView('movies') }}>Film</button>
              <button className={mode === 'vod' && view === 'series' ? 'is-active' : ''} onClick={() => { switchMode('vod'); changeView('series') }}>Serie TV</button>
              <button className={mode === 'iptv' && view !== 'favorites' ? 'is-active' : ''} onClick={() => { switchMode('iptv'); changeView('all') }}>Dirette</button>
              <button className={mode === 'vod' && view === 'continue' ? 'is-active' : ''} onClick={() => { switchMode('vod'); changeView('continue') }}>Continua</button>
              <button
                className={favoritesActive ? 'is-active' : ''}
                onClick={() => {
                  if (mode === 'iptv') { switchMode('iptv'); changeView('favorites') }
                  else { switchMode('vod'); changeView('media-favorites') }
                }}
              >La mia lista</button>
            </nav>
            <div className="tv-top-actions">
              <div className="tv-search">
                <Search size={18} />
                <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchPlaceholder} aria-label="Cerca" />
                {query && <button onClick={() => setQuery('')} aria-label="Cancella ricerca"><X size={16} /></button>}
              </div>
              <span className="tv-clock">{new Date(now).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
              <button className="tv-avatar" onClick={() => setSidebarOpen(true)} title={user.email}>{(user.name || user.email).slice(0, 1).toUpperCase()}</button>
            </div>
          </header>
        ) : (
        <header className="topbar topbar--nav">
          <div className="topbar-brand">
            <span className="brand-mark"><Tv size={20} /></span>
            <span className="topbar-brand-copy"><strong>IPTV</strong><small>DESKTOP</small></span>
          </div>

          <nav className="topbar-nav" aria-label="Sezioni">
            <button className={mode === 'iptv' && view !== 'favorites' ? 'is-active' : ''} onClick={() => { switchMode('iptv'); changeView('all') }}>Dirette</button>
            <button className={mode === 'vod' && view === 'movies' ? 'is-active' : ''} onClick={() => { switchMode('vod'); changeView('movies') }}>Film</button>
            <button className={mode === 'vod' && view === 'series' ? 'is-active' : ''} onClick={() => { switchMode('vod'); changeView('series') }}>Serie</button>
            <button className={mode === 'vod' && view === 'continue' ? 'is-active' : ''} onClick={() => { switchMode('vod'); changeView('continue') }}>Continua</button>
            <button
              className={favoritesActive ? 'is-active' : ''}
              onClick={() => {
                if (mode === 'iptv') { switchMode('iptv'); changeView('favorites') }
                else { switchMode('vod'); changeView('media-favorites') }
              }}
            >Preferiti</button>
          </nav>

          <button className="topbar-library" onClick={() => setSidebarOpen(true)}>
            <Library size={17} /><span>Libreria</span>
          </button>

          {showSearch && (
            <div className="global-search">
              <Search size={17} />
              <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchPlaceholder} aria-label={isVodMode ? 'Cerca nel catalogo' : 'Cerca canali'} />
              {query ? <button onClick={() => setQuery('')} aria-label="Cancella ricerca"><X size={15} /></button> : <kbd>/</kbd>}
            </div>
          )}

          <div className="app-clock">
            <strong>{new Date(now).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</strong>
            <small>{new Date(now).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })}</small>
          </div>

          {!isVodMode && <button className="icon-button" onClick={() => setGuideOpen(true)} aria-label="Guida TV" title="Guida TV"><CalendarDays size={18} /></button>}
          {!isVodMode && activeEpg?.type === 'url' && (
            <button className="icon-button" onClick={() => void refreshEpg()} disabled={refreshing} aria-label="Aggiorna EPG" title="Aggiorna EPG">
              <RefreshCw className={refreshing ? 'spin' : ''} size={17} />
            </button>
          )}
          <button className="topbar-avatar" onClick={() => setSidebarOpen(true)} title={user.email}>
            <span>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
          </button>
          <button className="icon-button" onClick={() => setModal('settings')} aria-label="Impostazioni" title="Impostazioni"><Settings size={18} /></button>
        </header>
        )}

        {isVodMode ? (
          <main className={`content content--vod ${vodRoute.name === 'browse' ? 'is-browse' : ''}`}>
            {vodRoute.name === 'browse' && (
              <>
                {isBrowseView && !androidTv && (
                  <div className="library-heading">
                    <div><h2>{title}</h2><p>Catalogo TMDB · riproduzione tramite provider esterno</p></div>
                    <div className="library-heading-meta"><span><LayoutList size={14} />Catalogo online</span></div>
                  </div>
                )}
                {isBrowseView && (
                  <VodBrowse
                    mediaType={view === 'movies' ? 'movie' : 'tv'}
                    query={query}
                    progress={progress}
                    tmdbConfigured={tmdbConfigured}
                    onOpen={openMedia}
                    onResume={playMedia}
                    onOpenSettings={() => setModal('settings')}
                  />
                )}
                {view === 'continue' && (
                  <ContinueWatching progress={progress} onResume={playMedia} onBrowse={() => changeView('movies')} />
                )}
                {view === 'media-favorites' && (
                  <MediaFavorites favorites={mediaFavorites} onOpen={openMedia} onBrowse={() => changeView('movies')} />
                )}
              </>
            )}
            {vodRoute.name === 'detail' && (
              <VodDetail
                mediaType={vodRoute.mediaType}
                id={vodRoute.id}
                progress={progress}
                favorite={isMediaFavorite(vodRoute.mediaType, vodRoute.id)}
                onToggleFavorite={toggleMediaFavorite}
                onBack={() => setVodRoute({ name: 'browse' })}
                onOpen={openMedia}
                onPlay={playMedia}
              />
            )}
            {vodRoute.name === 'play' && (
              <VodPlayer
                key={`${vodRoute.mediaType}-${vodRoute.id}-${vodRoute.season || 0}-${vodRoute.episode || 0}`}
                mediaType={vodRoute.mediaType}
                id={vodRoute.id}
                season={vodRoute.season}
                episode={vodRoute.episode}
                progress={progress}
                onBack={() => openMedia(vodRoute.mediaType, vodRoute.id)}
                onOpenDetail={() => openMedia(vodRoute.mediaType, vodRoute.id)}
                onProgress={updateVodProgress}
                onPlayEpisode={(season, episode) => playMedia('tv', vodRoute.id, season, episode)}
              />
            )}
          </main>
        ) : (
          <main className="content content--live">
            <div className="library-heading">
              <div><h2>{title}</h2><p>{filteredChannels.length.toLocaleString('it-IT')} {filteredChannels.length === 1 ? 'canale' : 'canali'}{query ? ` per “${query}”` : ''}</p></div>
              <div className="library-heading-meta">{activeEpg ? <span className="epg-connected"><Check size={13} />EPG collegata</span> : <button onClick={() => setModal('epg')}><Plus size={13} />Collega EPG</button>}<span><LayoutList size={14} />Dirette</span></div>
            </div>

            <div className="live-layout">
              <Player
                channel={selectedChannel}
                favorite={selectedChannel ? favorites.has(selectedChannel.id) : false}
                programmes={selectedProgrammes}
                now={now}
                onToggleFavorite={toggleFavorite}
                onPrevious={() => moveChannel(-1)}
                onNext={() => moveChannel(1)}
              />
              {data.channels.length > 0 && (
                <ChannelShelf
                  channels={filteredChannels}
                  selectedId={selectedChannelId || undefined}
                  favorites={favorites}
                  programmesByChannel={programmesByChannel}
                  now={now}
                  onSelect={(channel) => setSelectedChannelId(channel.id)}
                  onToggleFavorite={toggleFavorite}
                />
              )}
              {data.channels.length === 0 && (
                <button className="button button--primary live-import" onClick={() => setModal('playlist')}>
                  <Plus size={17} />Importa la tua prima playlist
                </button>
              )}
            </div>
          </main>
        )}
      </div>

      {modal === 'playlist' && <SourceDialog kind="playlist" onClose={closeModal} onAdd={addPlaylist} />}
      {modal === 'epg' && <SourceDialog kind="epg" onClose={closeModal} onAdd={addEpg} />}
      {modal === 'settings' && <SettingsDialog data={data} onClose={closeModal} onReset={resetData} />}
      {mode === 'iptv' && guideOpen && <GuideDialog channels={data.channels} programmesByChannel={programmesByChannel} now={now} onClose={() => setGuideOpen(false)} onAddEpg={() => { setGuideOpen(false); setModal('epg') }} onSelectChannel={(channel: Channel) => setSelectedChannelId(channel.id)} />}

      {toast && <div className={`toast toast--${toast.type}`} role="status">{toast.type === 'error' ? <CircleAlert size={18} /> : toast.type === 'success' ? <Check size={18} /> : <Star size={18} />}<span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Chiudi notifica"><X size={15} /></button></div>}
    </div>
  )
}
