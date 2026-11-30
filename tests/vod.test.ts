import { describe, expect, it } from 'vitest'
import { buildStreamUrl, parseProviderMessage } from '../src/lib/vixsrc'
import { episodeProgress, isUnfinished, nextEpisode, progressKey, progressPercent, seriesResume } from '../src/lib/progress'
import type { ProgressMap } from '../src/types'

function entry(position: number, duration: number, extra: Partial<ProgressMap[string]> = {}) {
  return { position, duration, updatedAt: '2026-11-30T10:00:00.000Z', ...extra }
}

describe('buildStreamUrl', () => {
  it('costruisce l’URL del film con i parametri del provider', () => {
    const url = new URL(buildStreamUrl({ mediaType: 'movie', tmdbId: 550 }))
    expect(url.origin).toBe('https://vixsrc.to')
    expect(url.pathname).toBe('/movie/550')
    expect(url.searchParams.get('lang')).toBe('it')
    expect(url.searchParams.get('autoplay')).toBe('false')
    expect(url.searchParams.has('startAt')).toBe(false)
  })

  it('aggiunge startAt e il percorso stagione/episodio per le serie', () => {
    const url = new URL(buildStreamUrl({ mediaType: 'tv', tmdbId: 1399, season: 2, episode: 5, startAt: 125.9 }))
    expect(url.pathname).toBe('/tv/1399/2/5')
    expect(url.searchParams.get('startAt')).toBe('125')
  })
})

describe('parseProviderMessage', () => {
  it('legge gli eventi annidati in PLAYER_EVENT, anche come stringa JSON', () => {
    expect(parseProviderMessage({
      type: 'PLAYER_EVENT',
      data: JSON.stringify({ event: 'timeupdate', currentTime: 42.7, duration: 3600 }),
    })).toEqual({ event: 'timeupdate', currentTime: 42.7, duration: 3600 })
    expect(parseProviderMessage({
      type: 'PLAYER_EVENT',
      event: { event: 'timeupdate', currentTime: 17, duration: 8348.3, video_id: '170060' },
    })).toEqual({ event: 'timeupdate', currentTime: 17, duration: 8348.3 })
  })

  it('legge gli eventi diretti e ignora payload non validi', () => {
    expect(parseProviderMessage({ event: 'pause', currentTime: 10, duration: 100 }))
      .toEqual({ event: 'pause', currentTime: 10, duration: 100 })
    expect(parseProviderMessage('non-json')).toBeUndefined()
    expect(parseProviderMessage({ currentTime: 10 })).toBeUndefined()
  })
})

describe('progress helpers', () => {
  it('usa chiavi distinte per film ed episodi', () => {
    expect(progressKey('movie', 550)).toBe('movie:550')
    expect(progressKey('tv', 1399, 2, 5)).toBe('tv:1399:2:5')
  })

  it('considera finito un contenuto vicino alla fine', () => {
    expect(isUnfinished(entry(120, 3600))).toBe(true)
    expect(isUnfinished(entry(3590, 3600))).toBe(false)
    expect(isUnfinished(entry(5, 3600))).toBe(false)
    expect(isUnfinished(undefined)).toBe(false)
    expect(progressPercent(entry(1800, 3600))).toBe(50)
  })

  it('trova l’episodio da riprendere e il successivo', () => {
    const progress: ProgressMap = {
      'tv:1399:1:1': entry(3200, 3600, { mediaType: 'tv', tmdbId: 1399, season: 1, episode: 1, updatedAt: '2026-11-29T10:00:00.000Z' }),
      'tv:1399:1:2': entry(600, 3600, { mediaType: 'tv', tmdbId: 1399, season: 1, episode: 2, updatedAt: '2026-11-30T10:00:00.000Z' }),
    }
    const resume = seriesResume(progress, 1399)
    expect(resume).toMatchObject({ season: 1, episode: 2 })
    expect(episodeProgress(progress, 1399, 1, 1)?.position).toBe(3200)
    expect(nextEpisode([{ episode_number: 1 }, { episode_number: 2 }, { episode_number: 3 }], 2)).toBe(3)
    expect(nextEpisode([{ episode_number: 1 }], 1)).toBeUndefined()
  })
})
