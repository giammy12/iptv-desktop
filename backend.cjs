'use strict'

const { DatabaseSync } = require('node:sqlite')
const crypto = require('node:crypto')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS playlists (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT,
  file_name TEXT,
  channel_count INTEGER NOT NULL DEFAULT 0,
  last_updated TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS channels (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  playlist_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  logo TEXT,
  group_title TEXT NOT NULL DEFAULT '',
  tvg_id TEXT,
  tvg_name TEXT,
  user_agent TEXT,
  referrer TEXT,
  headers TEXT,
  manifest_type TEXT,
  clear_key TEXT,
  clear_keys TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_channels_playlist ON channels(user_id, playlist_id);

CREATE TABLE IF NOT EXISTS epg_sources (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT,
  file_name TEXT,
  programmes TEXT NOT NULL DEFAULT '[]',
  last_updated TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  PRIMARY KEY (user_id, channel_id)
);

CREATE TABLE IF NOT EXISTS media_favorites (
  user_id TEXT NOT NULL,
  media_type TEXT NOT NULL,
  tmdb_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  poster TEXT,
  year TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, media_type, tmdb_id)
);

CREATE TABLE IF NOT EXISTS progress (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  media_type TEXT,
  tmdb_id INTEGER,
  season INTEGER,
  episode INTEGER,
  position REAL NOT NULL DEFAULT 0,
  duration REAL NOT NULL DEFAULT 0,
  title TEXT,
  poster TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS user_state (
  user_id TEXT PRIMARY KEY,
  active_epg_id TEXT
);
`

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 }

class BackendError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const derived = crypto.scryptSync(password, salt, SCRYPT.keyLength, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p })
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${derived.toString('base64')}`
}

function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, n, r, p, saltB64, hashB64] = parts
  try {
    const salt = Buffer.from(saltB64, 'base64')
    const expected = Buffer.from(hashB64, 'base64')
    if (expected.length === 0) return false
    const derived = crypto.scryptSync(password, salt, expected.length, { N: Number(n), r: Number(r), p: Number(p) })
    return crypto.timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

function text(value, max) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function optionalText(value, max) {
  const result = text(value, max)
  return result || null
}

function number(value) {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

function integer(value) {
  const result = Math.trunc(Number(value))
  return Number.isFinite(result) ? result : 0
}

function json(value) {
  if (!value || typeof value !== 'object') return null
  try {
    const encoded = JSON.stringify(value)
    return encoded.length <= 200_000 ? encoded : null
  } catch {
    return null
  }
}

function parseJson(value) {
  if (!value) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function safeArray(value, max) {
  return Array.isArray(value) ? value.slice(0, max) : []
}

function hashJson(value) {
  return crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex')
}

function createBackend({ filePath, legacyDir }) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const db = new DatabaseSync(filePath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec(SCHEMA)
  const dataHashes = new Map()
  const favoriteHashes = new Map()

  function transaction(action) {
    db.exec('BEGIN')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } catch (error) {
      try { db.exec('ROLLBACK') } catch {}
      throw error
    }
  }

  const userById = db.prepare('SELECT id, email, name, created_at FROM users WHERE id = ?')
  const userByEmail = db.prepare('SELECT * FROM users WHERE email = ?')

  function publicUser(row) {
    return { id: row.id, email: row.email, name: row.name, createdAt: row.created_at }
  }

  function setSession(userId) {
    db.prepare("INSERT INTO app_state (key, value) VALUES ('current_user', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(userId)
  }

  function clearSession() {
    db.prepare("DELETE FROM app_state WHERE key = 'current_user'").run()
  }

  function currentUserId() {
    const row = db.prepare("SELECT value FROM app_state WHERE key = 'current_user'").get()
    if (!row?.value) return null
    return userById.get(row.value)?.id || null
  }

  function hasData(userId) {
    const row = db.prepare('SELECT (SELECT COUNT(*) FROM playlists WHERE user_id = ?) + (SELECT COUNT(*) FROM channels WHERE user_id = ?) AS total').get(userId, userId)
    return Number(row?.total || 0) > 0
  }

  function importLegacy(userId) {
    if (!legacyDir || hasData(userId)) return
    const dataFile = path.join(legacyDir, 'iptv-desktop-data.json')
    try {
      const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
      if (data && Array.isArray(data.channels)) {
        saveData(userId, data)
        fs.renameSync(dataFile, `${dataFile}.imported`)
      }
    } catch {}
    const progressFile = path.join(legacyDir, 'iptv-desktop-progress.json')
    try {
      const progress = JSON.parse(fs.readFileSync(progressFile, 'utf8'))
      if (progress && typeof progress === 'object' && Object.keys(progress).length > 0) {
        saveProgress(userId, progress)
        fs.renameSync(progressFile, `${progressFile}.imported`)
      }
    } catch {}
  }

  function register({ email, password, name }) {
    const cleanEmail = text(email, 254).toLowerCase()
    if (!EMAIL_RE.test(cleanEmail)) throw new BackendError('invalid_email')
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new BackendError('weak_password')
    if (userByEmail.get(cleanEmail)) throw new BackendError('email_in_use')
    const id = crypto.randomUUID()
    try {
      db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, cleanEmail, text(name, 80), hashPassword(password), new Date().toISOString())
      db.prepare('INSERT INTO user_state (user_id, active_epg_id) VALUES (?, NULL)').run(id)
    } catch (error) {
      if (String(error?.code).includes('CONSTRAINT')) throw new BackendError('email_in_use')
      throw error
    }
    setSession(id)
    importLegacy(id)
    return publicUser(userById.get(id))
  }

  function login({ email, password }) {
    const row = userByEmail.get(text(email, 254).toLowerCase())
    if (!row || !verifyPassword(typeof password === 'string' ? password : '', row.password_hash)) {
      throw new BackendError('invalid_credentials')
    }
    setSession(row.id)
    importLegacy(row.id)
    return publicUser(userById.get(row.id))
  }

  function restore() {
    const id = currentUserId()
    if (!id) return null
    const row = userById.get(id)
    if (!row) {
      clearSession()
      return null
    }
    return publicUser(row)
  }

  function logout() {
    clearSession()
  }

  function requireUser(userId) {
    const id = userId || currentUserId()
    if (!id || !userById.get(id)) throw new BackendError('unauthorized')
    return id
  }

  function loadData(userId) {
    const id = requireUser(userId)
    const playlists = db.prepare('SELECT id, name, type, url, file_name, channel_count, last_updated FROM playlists WHERE user_id = ? ORDER BY rowid').all(id)
    const channels = db.prepare('SELECT * FROM channels WHERE user_id = ? ORDER BY position').all(id)
    const epgSources = db.prepare('SELECT id, name, type, url, file_name, programmes, last_updated FROM epg_sources WHERE user_id = ? ORDER BY rowid').all(id)
    const favorites = db.prepare('SELECT channel_id FROM favorites WHERE user_id = ?').all(id)
    const state = db.prepare('SELECT active_epg_id FROM user_state WHERE user_id = ?').get(id)
    const result = {
      version: 2,
      playlists: playlists.map((row) => ({
        id: row.id,
        name: row.name,
        type: row.type,
        url: row.url || undefined,
        fileName: row.file_name || undefined,
        channelCount: row.channel_count,
        lastUpdated: row.last_updated || undefined,
      })),
      channels: channels.map((row) => ({
        id: row.id,
        playlistId: row.playlist_id,
        name: row.name,
        url: row.url,
        logo: row.logo || undefined,
        group: row.group_title,
        tvgId: row.tvg_id || undefined,
        tvgName: row.tvg_name || undefined,
        userAgent: row.user_agent || undefined,
        referrer: row.referrer || undefined,
        headers: parseJson(row.headers),
        manifestType: row.manifest_type || undefined,
        clearKey: parseJson(row.clear_key),
        clearKeys: parseJson(row.clear_keys),
        position: row.position,
      })),
      favorites: favorites.map((row) => row.channel_id),
      epgSources: epgSources.map((row) => ({
        id: row.id,
        name: row.name,
        type: row.type,
        url: row.url || undefined,
        fileName: row.file_name || undefined,
        programmes: parseJson(row.programmes) || [],
        lastUpdated: row.last_updated || undefined,
      })),
      activeEpgId: state?.active_epg_id || null,
    }
    dataHashes.set(id, hashJson({ playlists: result.playlists, channels: result.channels, epgSources: result.epgSources, activeEpgId: result.activeEpgId }))
    favoriteHashes.set(id, hashJson(result.favorites))
    return result
  }

  function saveData(userId, data) {
    const id = requireUser(userId)
    const playlists = safeArray(data?.playlists, 1000)
    const channels = safeArray(data?.channels, 300000)
    const favorites = safeArray(data?.favorites, 300000)
    const epgSources = safeArray(data?.epgSources, 200)
    const activeEpgId = optionalText(data?.activeEpgId, 100)

    const insertPlaylist = db.prepare('INSERT INTO playlists (user_id, id, name, type, url, file_name, channel_count, last_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    const insertChannel = db.prepare('INSERT INTO channels (user_id, id, playlist_id, name, url, logo, group_title, tvg_id, tvg_name, user_agent, referrer, headers, manifest_type, clear_key, clear_keys, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const insertEpg = db.prepare('INSERT INTO epg_sources (user_id, id, name, type, url, file_name, programmes, last_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    const insertFavorite = db.prepare('INSERT OR IGNORE INTO favorites (user_id, channel_id) VALUES (?, ?)')

    const signature = hashJson({ playlists, channels, epgSources, activeEpgId })
    const favoriteSignature = hashJson(favorites)
    if (dataHashes.get(id) === signature && favoriteHashes.get(id) === favoriteSignature) return
    const structureUnchanged = dataHashes.get(id) === signature

    transaction(() => {
      if (!structureUnchanged) {
        db.prepare('DELETE FROM channels WHERE user_id = ?').run(id)
        db.prepare('DELETE FROM playlists WHERE user_id = ?').run(id)
        db.prepare('DELETE FROM epg_sources WHERE user_id = ?').run(id)
        for (const playlist of playlists) {
          const playlistId = text(playlist?.id, 100)
          if (!playlistId) continue
          insertPlaylist.run(
            id,
            playlistId,
            text(playlist?.name, 200) || 'Playlist',
            playlist?.type === 'file' ? 'file' : 'url',
            optionalText(playlist?.url, 4000),
            optionalText(playlist?.fileName, 300),
            integer(playlist?.channelCount),
            optionalText(playlist?.lastUpdated, 40),
          )
        }
        for (const channel of channels) {
          const channelId = text(channel?.id, 200)
          const url = text(channel?.url, 8000)
          if (!channelId || !url) continue
          insertChannel.run(
            id,
            channelId,
            text(channel?.playlistId, 100),
            text(channel?.name, 500) || 'Canale',
            url,
            optionalText(channel?.logo, 4000),
            text(channel?.group, 300),
            optionalText(channel?.tvgId, 300),
            optionalText(channel?.tvgName, 300),
            optionalText(channel?.userAgent, 500),
            optionalText(channel?.referrer, 4000),
            json(channel?.headers),
            optionalText(channel?.manifestType, 20),
            json(channel?.clearKey),
            json(channel?.clearKeys),
            integer(channel?.position),
          )
        }
        for (const source of epgSources) {
          const sourceId = text(source?.id, 100)
          if (!sourceId) continue
          const programmes = Array.isArray(source?.programmes) ? source.programmes.slice(0, 400000) : []
          insertEpg.run(
            id,
            sourceId,
            text(source?.name, 200) || 'Guida',
            source?.type === 'file' ? 'file' : 'url',
            optionalText(source?.url, 4000),
            optionalText(source?.fileName, 300),
            JSON.stringify(programmes),
            optionalText(source?.lastUpdated, 40),
          )
        }
        db.prepare('INSERT INTO user_state (user_id, active_epg_id) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET active_epg_id = excluded.active_epg_id')
          .run(id, activeEpgId)
      }
      db.prepare('DELETE FROM favorites WHERE user_id = ?').run(id)
      for (const channelId of favorites) {
        const cleanId = text(channelId, 200)
        if (cleanId) insertFavorite.run(id, cleanId)
      }
    })
    dataHashes.set(id, signature)
    favoriteHashes.set(id, favoriteSignature)
  }

  function loadProgress(userId) {
    const id = requireUser(userId)
    const rows = db.prepare('SELECT * FROM progress WHERE user_id = ?').all(id)
    const progress = {}
    for (const row of rows) {
      progress[row.key] = {
        position: row.position,
        duration: row.duration,
        updatedAt: row.updated_at,
        title: row.title || undefined,
        poster: row.poster || undefined,
        mediaType: row.media_type === 'tv' || row.media_type === 'movie' ? row.media_type : undefined,
        season: row.season || undefined,
        episode: row.episode || undefined,
        tmdbId: row.tmdb_id || undefined,
      }
    }
    return progress
  }

  function saveProgress(userId, progress) {
    const id = requireUser(userId)
    const entries = Object.entries(progress && typeof progress === 'object' ? progress : {}).slice(0, 5000)
    const insert = db.prepare('INSERT INTO progress (user_id, key, media_type, tmdb_id, season, episode, position, duration, title, poster, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    transaction(() => {
      db.prepare('DELETE FROM progress WHERE user_id = ?').run(id)
      for (const [key, entry] of entries) {
        if (!entry || typeof entry !== 'object') continue
        const safeKey = text(key, 300)
        if (!safeKey) continue
        const mediaType = entry.mediaType === 'tv' || entry.mediaType === 'movie' ? entry.mediaType : null
        insert.run(
          id,
          safeKey,
          mediaType,
          entry.tmdbId ? integer(entry.tmdbId) : null,
          entry.season ? integer(entry.season) : null,
          entry.episode ? integer(entry.episode) : null,
          Math.max(0, number(entry.position)),
          Math.max(0, number(entry.duration)),
          optionalText(entry.title, 500),
          optionalText(entry.poster, 4000),
          optionalText(entry.updatedAt, 40) || new Date().toISOString(),
        )
      }
    })
  }

  function loadMediaFavorites(userId) {
    const id = requireUser(userId)
    const rows = db.prepare('SELECT * FROM media_favorites WHERE user_id = ? ORDER BY created_at DESC').all(id)
    return rows.map((row) => ({
      mediaType: row.media_type,
      id: row.tmdb_id,
      title: row.title,
      poster: row.poster || undefined,
      year: row.year || undefined,
      createdAt: row.created_at,
    }))
  }

  function saveMediaFavorites(userId, items) {
    const id = requireUser(userId)
    const list = safeArray(items, 5000)
    const insert = db.prepare('INSERT OR REPLACE INTO media_favorites (user_id, media_type, tmdb_id, title, poster, year, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    transaction(() => {
      db.prepare('DELETE FROM media_favorites WHERE user_id = ?').run(id)
      for (const item of list) {
        const mediaType = item?.mediaType === 'tv' ? 'tv' : item?.mediaType === 'movie' ? 'movie' : null
        const tmdbId = integer(item?.id)
        if (!mediaType || !tmdbId) continue
        insert.run(
          id,
          mediaType,
          tmdbId,
          text(item?.title, 500) || 'Senza titolo',
          optionalText(item?.poster, 4000),
          optionalText(item?.year, 10),
          optionalText(item?.createdAt, 40) || new Date().toISOString(),
        )
      }
    })
  }

  function close() {
    try { db.close() } catch {}
  }

  return {
    register,
    login,
    restore,
    logout,
    currentUserId,
    loadData,
    saveData,
    loadProgress,
    saveProgress,
    loadMediaFavorites,
    saveMediaFavorites,
    close,
  }
}

module.exports = { createBackend, BackendError }
