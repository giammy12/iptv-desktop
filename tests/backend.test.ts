import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { createBackend } = require('../backend.cjs')

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-backend-test-'))
  const backend = createBackend({ filePath: path.join(dir, 'test.db'), legacyDir: dir })
  return { dir, backend }
}

const sampleData = {
  version: 2,
  playlists: [{ id: 'p1', name: 'Lista', type: 'url', channelCount: 1 }],
  channels: [{ id: 'c1', playlistId: 'p1', name: 'Canale', url: 'https://example.com/x.m3u8', group: 'Demo', position: 0 }],
  favorites: ['c1'],
  epgSources: [],
  activeEpgId: null,
}

describe('backend locale', () => {
  it('registra, accede e isola i dati per utente', () => {
    const { backend } = setup()
    const first = backend.register({ email: 'One@Example.com', password: 'password123', name: 'Uno' })
    expect(first.email).toBe('one@example.com')
    expect(backend.restore()?.id).toBe(first.id)

    backend.saveData(null, sampleData)
    backend.saveProgress(null, {
      'movie:550': { position: 120, duration: 3600, updatedAt: '2026-11-30T10:00:00.000Z', title: 'Fight Club', mediaType: 'movie', tmdbId: 550 },
    })
    backend.saveMediaFavorites(null, [{ mediaType: 'movie', id: 550, title: 'Fight Club' }])

    backend.logout()
    expect(backend.restore()).toBeNull()

    const second = backend.register({ email: 'two@example.com', password: 'password123' })
    expect(backend.loadData().channels).toHaveLength(0)
    expect(backend.loadProgress()).toEqual({})
    expect(backend.loadMediaFavorites()).toEqual([])

    backend.logout()
    backend.login({ email: 'one@example.com', password: 'password123' })
    expect(backend.loadData().channels[0].name).toBe('Canale')
    expect(backend.loadProgress()['movie:550'].position).toBe(120)
    expect(backend.loadMediaFavorites()[0].id).toBe(550)
    backend.close()
    void second
  })

  it('rifiuta password errate e email duplicate', () => {
    const { backend } = setup()
    backend.register({ email: 'user@example.com', password: 'password123' })
    expect(() => backend.login({ email: 'user@example.com', password: 'sbagliata' })).toThrow()
    expect(() => backend.register({ email: 'user@example.com', password: 'password123' })).toThrow()
    expect(() => backend.register({ email: 'non-valida', password: 'password123' })).toThrow()
    expect(() => backend.register({ email: 'ok@example.com', password: 'corta' })).toThrow()
    backend.close()
  })

  it('importa una sola volta i dati locali nel primo account', () => {
    const { dir, backend } = setup()
    fs.writeFileSync(path.join(dir, 'iptv-desktop-data.json'), JSON.stringify(sampleData))
    fs.writeFileSync(path.join(dir, 'iptv-desktop-progress.json'), JSON.stringify({
      'movie:550': { position: 30, duration: 100, updatedAt: '2026-11-30T10:00:00.000Z', mediaType: 'movie', tmdbId: 550 },
    }))
    backend.register({ email: 'migrate@example.com', password: 'password123' })
    expect(backend.loadData().channels[0].name).toBe('Canale')
    expect(backend.loadProgress()['movie:550'].position).toBe(30)
    expect(fs.existsSync(path.join(dir, 'iptv-desktop-data.json.imported'))).toBe(true)
    backend.close()
  })
})
