import { useCallback, useEffect, useRef, useState } from 'react'
import { Clapperboard, LogOut, Radio, Search, Tv2, Bookmark } from 'lucide-react'
import type { Channel, MediaFavorite, MediaType, ProgressMap, User } from '../types'
import type { MediaCard } from '../lib/tmdb'
import { installTvNavigation, resetTvFocus, setTvNavigationHandlers } from './navigation'
import { TvBrowse } from './screens/TvBrowse'
import { TvDetail } from './screens/TvDetail'
import { TvSearch } from './screens/TvSearch'
import { TvLive } from './screens/TvLive'
import { TvList } from './screens/TvList'
import { TvPlayer, type PlayTarget, type VodProgressPayload } from './screens/TvPlayer'
import { TvPairing } from './screens/TvPairing'
import './tv.css'

type Section = 'movies' | 'series' | 'live' | 'search' | 'mylist'

type Route =
  | { name: 'section'; section: Section }
  | { name: 'detail'; mediaType: MediaType; id: number }
  | { name: 'player'; target: PlayTarget }

const NAV: Array<{ section: Section; label: string; icon: typeof Tv2 }> = [
  { section: 'movies', label: 'Film', icon: Clapperboard },
  { section: 'series', label: 'Serie TV', icon: Tv2 },
  { section: 'live', label: 'Dirette', icon: Radio },
  { section: 'search', label: 'Cerca', icon: Search },
  { section: 'mylist', label: 'La mia lista', icon: Bookmark },
]

interface TvAppProps {
  user: User
  channels: Channel[]
  progress: ProgressMap
  mediaFavorites: MediaFavorite[]
  isMediaFavorite: (mediaType: MediaType, id: number) => boolean
  onToggleMediaFavorite: (media: { mediaType: MediaType; id: number; title: string; poster?: string; year?: string }) => void
  onVodProgress: (payload: VodProgressPayload) => void
  onAddPlaylistUrl: (url: string, name: string) => Promise<void> | void
  onLogout: () => void
}

export function TvApp({
  user,
  channels,
  progress,
  mediaFavorites,
  isMediaFavorite,
  onToggleMediaFavorite,
  onVodProgress,
  onAddPlaylistUrl,
  onLogout,
}: TvAppProps) {
  const [route, setRoute] = useState<Route>({ name: 'section', section: 'movies' })
  const [clock, setClock] = useState(() => Date.now())
  const [showPairing, setShowPairing] = useState(false)
  const historyRef = useRef<Route[]>([])
  const routeRef = useRef(route)
  routeRef.current = route
  const pairingRef = useRef(showPairing)
  pairingRef.current = showPairing

  useEffect(() => { installTvNavigation() }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const go = useCallback((next: Route) => {
    historyRef.current.push(routeRef.current)
    setRoute(next)
  }, [])

  const selectSection = useCallback((section: Section) => {
    historyRef.current = []
    setRoute({ name: 'section', section })
  }, [])

  const back = useCallback((): boolean => {
    if (pairingRef.current) { setShowPairing(false); return true }
    const prev = historyRef.current.pop()
    if (prev) { setRoute(prev); return true }
    const currentRoute = routeRef.current
    if (currentRoute.name !== 'section' || currentRoute.section !== 'movies') {
      setRoute({ name: 'section', section: 'movies' })
      return true
    }
    return false
  }, [])

  useEffect(() => {
    setTvNavigationHandlers({ onBack: back })
  }, [back])

  // Riporta il focus all'inizio ad ogni cambio schermata o apertura/chiusura dialog.
  useEffect(() => {
    resetTvFocus(route.name === 'player' ? 120 : 80)
  }, [route, showPairing])

  // Gestione del tasto Indietro di Capacitor (Android).
  useEffect(() => {
    const handler = (event: Event) => {
      if (back()) event.preventDefault()
    }
    window.addEventListener('iptv:back', handler)
    return () => window.removeEventListener('iptv:back', handler)
  }, [back])

  const openDetail = useCallback((card: MediaCard) => {
    go({ name: 'detail', mediaType: card.mediaType, id: card.id })
  }, [go])

  const playVod = useCallback((mediaType: MediaType, id: number, season?: number, episode?: number) => {
    go({ name: 'player', target: { kind: 'vod', mediaType, id, season, episode } })
  }, [go])

  const heroPlay = useCallback((card: MediaCard) => {
    if (card.mediaType === 'movie') playVod('movie', card.id)
    else go({ name: 'detail', mediaType: 'tv', id: card.id })
  }, [go, playVod])

  const resume = useCallback((item: { mediaType: MediaType; id: number; season?: number; episode?: number }) => {
    playVod(item.mediaType, item.id, item.season, item.episode)
  }, [playVod])

  const playChannel = useCallback((channel: Channel) => {
    go({ name: 'player', target: { kind: 'live', channel } })
  }, [go])

  const toggleFromCard = useCallback((card: MediaCard) => {
    onToggleMediaFavorite({ mediaType: card.mediaType, id: card.id, title: card.title, poster: card.poster, year: card.year })
  }, [onToggleMediaFavorite])

  const activeSection = route.name === 'section' ? route.section : null
  const showChrome = route.name !== 'player'

  return (
    <div className="tv-root">
      {showChrome && (
        <header className="ntv-topbar">
          <div className="tv-logo"><span className="tv-logo-mark"><Tv2 size={22} /></span>STREAM</div>
          <nav className="ntv-nav" aria-label="Sezioni">
            {NAV.map((item) => {
              const Icon = item.icon
              const isActive = activeSection === item.section
              return (
                <button
                  key={item.section}
                  type="button"
                  className={`ntv-nav-item ${isActive ? 'is-active' : ''}`}
                  data-focusable
                  onClick={() => selectSection(item.section)}
                >
                  <Icon size={18} />{item.label}
                </button>
              )
            })}
          </nav>
          <div className="ntv-topbar-right">
            <span className="ntv-clock">{new Date(clock).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
            <button type="button" className="ntv-avatar" data-focusable onClick={onLogout} title={`Esci (${user.email})`}>
              <span>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
              <LogOut size={15} />
            </button>
          </div>
        </header>
      )}

      <main className={`tv-main ${route.name === 'player' ? 'is-player' : ''}`}>
        {route.name === 'section' && route.section === 'movies' && (
          <TvBrowse mediaType="movie" progress={progress} inMyList={(c) => isMediaFavorite(c.mediaType, c.id)} onPlay={heroPlay} onOpenDetail={openDetail} onToggleList={toggleFromCard} onResume={resume} />
        )}
        {route.name === 'section' && route.section === 'series' && (
          <TvBrowse mediaType="tv" progress={progress} inMyList={(c) => isMediaFavorite(c.mediaType, c.id)} onPlay={heroPlay} onOpenDetail={openDetail} onToggleList={toggleFromCard} onResume={resume} />
        )}
        {route.name === 'section' && route.section === 'live' && (
          <TvLive channels={channels} onPlayChannel={playChannel} onAddPlaylist={() => setShowPairing(true)} />
        )}
        {route.name === 'section' && route.section === 'search' && (
          <TvSearch progress={progress} onOpenDetail={openDetail} />
        )}
        {route.name === 'section' && route.section === 'mylist' && (
          <TvList favorites={mediaFavorites} progress={progress} onOpenDetail={openDetail} onResume={resume} />
        )}

        {route.name === 'detail' && (
          <TvDetail
            key={`${route.mediaType}-${route.id}`}
            mediaType={route.mediaType}
            id={route.id}
            progress={progress}
            favorite={isMediaFavorite(route.mediaType, route.id)}
            onToggleFavorite={onToggleMediaFavorite}
            onPlay={playVod}
            onOpenDetail={openDetail}
          />
        )}

        {route.name === 'player' && (
          <TvPlayer
            key={route.target.kind === 'vod' ? `${route.target.mediaType}-${route.target.id}-${route.target.season || 0}-${route.target.episode || 0}` : route.target.channel.id}
            target={route.target}
            progress={progress}
            onExit={() => back()}
            onProgress={onVodProgress}
            onPlayEpisode={(season, episode) => {
              if (route.target.kind === 'vod') playVod('tv', route.target.id, season, episode)
            }}
          />
        )}
      </main>

      {showPairing && (
        <TvPairing onAddPlaylistUrl={onAddPlaylistUrl} onClose={() => setShowPairing(false)} />
      )}
    </div>
  )
}
