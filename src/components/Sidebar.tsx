import {
  CalendarDays,
  ChevronRight,
  Clapperboard,
  Clock3,
  ListVideo,
  MonitorPlay,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  Star,
  Trash2,
  Tv,
  X,
} from 'lucide-react'
import type { AppData, Playlist, User } from '../types'
import { UserBadge } from './AuthScreen'

export type LibraryView = 'all' | 'favorites' | 'movies' | 'series' | 'continue' | 'media-favorites'
export type AppMode = 'iptv' | 'vod'

interface SidebarProps {
  data: AppData
  mode: AppMode
  user: User
  open: boolean
  view: LibraryView
  activePlaylistId: string
  activeEpgId: string | null
  mediaFavoritesCount: number
  continueCount: number
  onClose: () => void
  onViewChange: (view: LibraryView) => void
  onPlaylistChange: (id: string) => void
  onEpgChange: (id: string) => void
  onAddPlaylist: () => void
  onAddEpg: () => void
  onRefreshPlaylist: (playlist: Playlist) => void
  onDeletePlaylist: (playlist: Playlist) => void
  onDeleteEpg: (id: string) => void
  onSettings: () => void
  onLogout: () => void
}

export function Sidebar({
  data,
  mode,
  user,
  open,
  view,
  activePlaylistId,
  activeEpgId,
  mediaFavoritesCount,
  continueCount,
  onClose,
  onViewChange,
  onPlaylistChange,
  onEpgChange,
  onAddPlaylist,
  onAddEpg,
  onRefreshPlaylist,
  onDeletePlaylist,
  onDeleteEpg,
  onSettings,
  onLogout,
}: SidebarProps) {
  return (
    <>
      {open && <button className="sidebar-backdrop" onClick={onClose} aria-label="Chiudi menu" />}
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <div className="brand">
          <span className="brand-mark"><Tv size={22} /></span>
          <span><strong>IPTV Desktop</strong><small>Il tuo intrattenimento</small></span>
          <button className="icon-button sidebar-close" onClick={onClose} aria-label="Chiudi menu"><X size={18} /></button>
        </div>

        <UserBadge user={user} onLogout={onLogout} />

        {mode === 'iptv' ? (
          <>
            <nav className="main-nav" aria-label="Dirette">
              <span className="nav-label">Dirette</span>
              <button className={view === 'all' ? 'is-active' : ''} onClick={() => onViewChange('all')}>
                <Radio size={18} /><span>Tutti i canali</span><span className="nav-count">{data.channels.length}</span>
              </button>
              <button className={view === 'favorites' ? 'is-active' : ''} onClick={() => onViewChange('favorites')}>
                <Star size={18} /><span>Preferiti</span><span className="nav-count">{data.favorites.length}</span>
              </button>
            </nav>

            <div className="sidebar-section">
              <div className="sidebar-section-heading">
                <span>Le tue liste</span>
                <button className="icon-button" onClick={onAddPlaylist} aria-label="Aggiungi playlist" title="Aggiungi playlist"><Plus size={17} /></button>
              </div>
              <button
                className={`playlist-item ${activePlaylistId === 'all' ? 'is-active' : ''}`}
                onClick={() => onPlaylistChange('all')}
              >
                <ListVideo size={17} /><span>Tutte le playlist</span><ChevronRight size={14} />
              </button>
              {data.playlists.map((playlist) => (
                <div className={`playlist-item ${activePlaylistId === playlist.id ? 'is-active' : ''}`} key={playlist.id}>
                  <button className="playlist-select" onClick={() => onPlaylistChange(playlist.id)} title={playlist.name}>
                    <ListVideo size={17} /><span><strong>{playlist.name}</strong><small>{playlist.channelCount} canali{playlist.type === 'url' ? ' · auto 24h' : ''}</small></span>
                  </button>
                  <div className="playlist-actions">
                    {playlist.type === 'url' && (
                      <button className="icon-button" onClick={() => onRefreshPlaylist(playlist)} aria-label={`Aggiorna ${playlist.name}`} title="Aggiorna"><RefreshCw size={13} /></button>
                    )}
                    <button className="icon-button danger-hover" onClick={() => onDeletePlaylist(playlist)} aria-label={`Elimina ${playlist.name}`} title="Elimina"><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
              {data.playlists.length === 0 && (
                <button className="sidebar-empty" onClick={onAddPlaylist}>
                  <Plus size={18} /><span>Aggiungi la prima lista M3U</span>
                </button>
              )}
            </div>

            <div className="sidebar-section epg-sources">
              <div className="sidebar-section-heading">
                <span>Guida EPG</span>
                <button className="icon-button" onClick={onAddEpg} aria-label="Aggiungi guida EPG" title="Aggiungi EPG"><Plus size={17} /></button>
              </div>
              {data.epgSources.map((source) => (
                <div className={`epg-source-item ${activeEpgId === source.id ? 'is-active' : ''}`} key={source.id}>
                  <button onClick={() => onEpgChange(source.id)} title={source.name}>
                    <CalendarDays size={16} /><span>{source.name}</span>
                  </button>
                  <button className="icon-button danger-hover" onClick={() => onDeleteEpg(source.id)} aria-label={`Elimina ${source.name}`} title="Elimina EPG"><Trash2 size={13} /></button>
                </div>
              ))}
              {data.epgSources.length === 0 && <p className="sidebar-hint">Aggiungi una guida XMLTV per vedere i programmi in onda.</p>}
            </div>
          </>
        ) : (
          <nav className="main-nav" aria-label="On demand">
            <span className="nav-label">On demand</span>
            <button className={view === 'movies' ? 'is-active' : ''} onClick={() => onViewChange('movies')}>
              <Clapperboard size={18} /><span>Film</span>
            </button>
            <button className={view === 'series' ? 'is-active' : ''} onClick={() => onViewChange('series')}>
              <MonitorPlay size={18} /><span>Serie TV</span>
            </button>
            <button className={view === 'continue' ? 'is-active' : ''} onClick={() => onViewChange('continue')}>
              <Clock3 size={18} /><span>Continua a guardare</span><span className="nav-count">{continueCount}</span>
            </button>
            <button className={view === 'media-favorites' ? 'is-active' : ''} onClick={() => onViewChange('media-favorites')}>
              <Star size={18} /><span>Preferiti</span><span className="nav-count">{mediaFavoritesCount}</span>
            </button>
            <p className="sidebar-hint sidebar-hint--vod">Catalogo TMDB · riproduzione tramite provider esterno.</p>
          </nav>
        )}

        <div className="sidebar-footer">
          <button onClick={onSettings}><Settings size={17} /><span>Impostazioni</span><ChevronRight size={14} /></button>
          <div className="sidebar-version"><span className="status-dot" />Pronto · dati nel tuo account</div>
        </div>
      </aside>
    </>
  )
}
