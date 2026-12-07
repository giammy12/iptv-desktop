import { useEffect, useMemo, useState } from 'react'
import { Play, Star } from 'lucide-react'
import type { Channel, Programme } from '../types'
import { currentProgramme, epgKey } from '../lib/epg'
import { ChannelLogo } from './ChannelLogo'

interface ChannelShelfProps {
  channels: Channel[]
  selectedId?: string
  favorites: Set<string>
  programmesByChannel: Map<string, Programme[]>
  now: number
  onSelect: (channel: Channel) => void
  onToggleFavorite: (id: string) => void
}

export function ChannelShelf({ channels, selectedId, favorites, programmesByChannel, now, onSelect, onToggleFavorite }: ChannelShelfProps) {
  const [group, setGroup] = useState('all')
  const [visible, setVisible] = useState(120)

  const groups = useMemo(() => [...new Set(channels.map((channel) => channel.group))].sort((left, right) => left.localeCompare(right, 'it')), [channels])
  const filtered = useMemo(() => group === 'all' ? channels : channels.filter((channel) => channel.group === group), [channels, group])

  useEffect(() => { setVisible(120) }, [channels, group])

  if (channels.length === 0) return null

  return (
    <section className="channel-shelf">
      <header className="channel-shelf-heading">
        <div>
          <span className="shelf-kicker">DIRETTE</span>
          <h2>Canali <span>{filtered.length.toLocaleString('it-IT')}</span></h2>
        </div>
        <select aria-label="Filtra per gruppo" value={group} onChange={(event) => setGroup(event.target.value)}>
          <option value="all">Tutti i gruppi</option>
          {groups.map((name) => <option value={name} key={name}>{name}</option>)}
        </select>
      </header>

      <div className="channel-shelf-scroller">
        {filtered.slice(0, visible).map((channel) => {
          const current = currentProgramme(programmesByChannel.get(epgKey(channel)), now)
          const isFavorite = favorites.has(channel.id)
          const start = current ? Date.parse(current.start) : 0
          const stop = current ? Date.parse(current.stop) : 0
          const percent = current && stop > start
            ? Math.min(100, Math.max(0, ((now - start) / (stop - start)) * 100))
            : 0
          return (
            <article className={`channel-card ${selectedId === channel.id ? 'is-selected' : ''}`} key={channel.id}>
              <button className="channel-card-main" onClick={() => onSelect(channel)} title={channel.name}>
                <ChannelLogo name={channel.name} src={channel.logo} size="medium" />
                <span className="channel-card-copy">
                  <strong>{channel.name}</strong>
                  <small>{current ? current.title : channel.group}</small>
                  {current && <span className="channel-card-progress" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>}
                </span>
                <Play className="channel-card-play" size={13} fill="currentColor" />
              </button>
              <button
                className={`channel-card-fav ${isFavorite ? 'is-favorite' : ''}`}
                onClick={() => onToggleFavorite(channel.id)}
                aria-label={isFavorite ? `Rimuovi ${channel.name} dai preferiti` : `Aggiungi ${channel.name} ai preferiti`}
              >
                <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
            </article>
          )
        })}
      </div>

      {visible < filtered.length && (
        <button className="load-more" onClick={() => setVisible((value) => value + 120)}>
          Mostra altri canali <span>{filtered.length - visible} rimanenti</span>
        </button>
      )}
    </section>
  )
}
