import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Radio, Tv } from 'lucide-react'
import type { Channel } from '../../types'

interface TvLiveProps {
  channels: Channel[]
  onPlayChannel: (channel: Channel) => void
  onAddPlaylist: () => void
}

export function TvLive({ channels, onPlayChannel, onAddPlaylist }: TvLiveProps) {
  const groups = useMemo(() => {
    const map = new Map<string, Channel[]>()
    for (const channel of channels) {
      const key = channel.group || 'Generale'
      const list = map.get(key) || []
      list.push(channel)
      map.set(key, list)
    }
    return [...map.entries()]
  }, [channels])

  const [activeGroup, setActiveGroup] = useState<string>(groups[0]?.[0] || '')
  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!groups.some(([name]) => name === activeGroup)) {
      setActiveGroup(groups[0]?.[0] || '')
    }
  }, [groups, activeGroup])

  const activeChannels = groups.find(([name]) => name === activeGroup)?.[1] || []

  if (channels.length === 0) {
    return (
      <div className="tv-live tv-live-empty" data-focus-page>
        <span className="tv-empty-icon"><Radio size={30} /></span>
        <strong>Nessun canale</strong>
        <p>Aggiungi una playlist M3U: col QR puoi incollare il link comodamente dal telefono.</p>
        <button type="button" className="tvbtn tvbtn--primary" data-focusable data-focus-initial onClick={onAddPlaylist}>
          <Plus size={18} />Aggiungi playlist
        </button>
      </div>
    )
  }

  return (
    <div className="tv-live" data-focus-page>
      <div className="tv-live-head">
        <h1>Dirette</h1>
        <span className="tv-live-count">{channels.length.toLocaleString('it-IT')} canali · {groups.length} categorie</span>
        <button type="button" className="tv-live-add" data-focusable onClick={onAddPlaylist}>
          <Plus size={16} />Aggiungi playlist
        </button>
      </div>

      <div className="tv-live-layout">
        <aside className="tv-live-cats" aria-label="Categorie">
          {groups.map(([name, list], index) => (
            <button
              key={name}
              type="button"
              className={`tv-live-cat ${name === activeGroup ? 'is-active' : ''}`}
              data-focusable
              data-focus-initial={index === 0 ? '' : undefined}
              onFocus={() => setActiveGroup(name)}
              onClick={() => setActiveGroup(name)}
            >
              <span className="tv-live-cat-name">{name}</span>
              <span className="tv-live-cat-count">{list.length}</span>
            </button>
          ))}
        </aside>

        <div className="tv-live-grid" ref={gridRef} data-focus-row>
          {activeChannels.map((channel, index) => (
            <button
              key={channel.id}
              type="button"
              className="tv-channel"
              data-focusable
              onClick={() => onPlayChannel(channel)}
            >
              <span className="tv-channel-logo">
                <span className="tv-channel-badge">LIVE</span>
                {channel.logo ? <img src={channel.logo} alt="" loading="lazy" draggable={false} /> : <Tv size={26} />}
              </span>
              <span className="tv-channel-name">{String(index + 1).padStart(2, '0')} · {channel.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
