const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require('electron')
const { pathToFileURL } = require('node:url')
const { createBackend } = require('./backend.cjs')
const fs = require('node:fs/promises')
const http = require('node:http')
const crypto = require('node:crypto')
const path = require('node:path')

const DEV_URL = process.env.VITE_DEV_SERVER_URL || (!app.isPackaged ? 'http://127.0.0.1:5173' : null)
const MAX_TEXT_BYTES = 40 * 1024 * 1024
const DEV_PROXY = process.env.IPTV_DEV_PROXY?.trim()
if (DEV_PROXY) {
  // Solo per debug locale: tutto il traffico Chromium passa dal proxy di HTTP Toolkit.
  app.commandLine.appendSwitch('proxy-server', DEV_PROXY)
  app.commandLine.appendSwitch('ignore-certificate-errors')
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
// UA Chrome/Windows 10: alcuni provider (e Cloudflare) bloccano lo UA Electron.
app.userAgentFallback = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome || '142.0.0.0'} Safari/537.36`
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'iptv-desktop-settings.json')
const TMDB_BASE_URL = 'https://api.themoviedb.org/3'
// Chiave del progetto "film esplorer": usata solo se non ne viene configurata una.
const DEFAULT_TMDB_API_KEY = '01f45505f878c38cde9fed9c396f9e9a'
const TMDB_CACHE_TTL = 30 * 60 * 1000
const tmdbCache = new Map()
let mainWindow = null
let backend = null
const streamHeaderOverrides = new Map()
let localServer = null
let localOrigin = null
let appStartUrl = null
const LOCAL_TOKEN = crypto.randomBytes(18).toString('hex')
const LOCAL_PATH = `/${LOCAL_TOKEN}/`

function setHeaderValue(headers, name, value) {
  const existing = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase())
  if (existing) delete headers[existing]
  headers[name] = value
}

function sanitizedHeaders(source) {
  const result = {}
  if (!source || typeof source !== 'object') return result
  for (const [name, value] of Object.entries(source)) {
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name) || typeof value !== 'string' || /[\r\n]/.test(value)) continue
    if (['content-length', 'connection', 'transfer-encoding'].includes(name.toLowerCase())) continue
    setHeaderValue(result, name, value)
  }
  return result
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      codeCache: true,
    },
  },
  {
    scheme: 'stream',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

async function registerAppProtocol() {
  const distRoot = path.join(__dirname, 'dist')
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host !== 'bundle') return new Response('Not found', { status: 404 })
      const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^\/+/, '')
      const filePath = path.resolve(distRoot, relative)
      if (!filePath.startsWith(`${path.resolve(distRoot)}${path.sep}`)) {
        return new Response('Forbidden', { status: 403 })
      }
      const body = await fs.readFile(filePath)
      return new Response(body, {
        headers: { 'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream' },
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

// In produzione il renderer viene servito da un'origine http://127.0.0.1 con token casuale.
// Serve a inviare un Referer HTTP valido al player esterno (vixsrc rifiuta le origini opache).
async function startLocalServer() {
  const distRoot = path.resolve(path.join(__dirname, 'dist'))
  const server = http.createServer((request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url || '/', 'http://127.0.0.1')
        if (!url.pathname.startsWith(LOCAL_PATH)) {
          response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          response.end('Not found')
          return
        }
        const relative = decodeURIComponent(url.pathname.slice(LOCAL_PATH.length)) || 'index.html'
        const filePath = path.resolve(distRoot, relative)
        if (filePath !== distRoot && !filePath.startsWith(`${distRoot}${path.sep}`)) {
          response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
          response.end('Forbidden')
          return
        }
        const body = await fs.readFile(filePath)
        response.writeHead(200, {
          'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(body)
      } catch {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        response.end('Not found')
      }
    })()
  })
  const listen = (port) => new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.removeListener('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, '127.0.0.1')
  })
  try {
    // Porta fissa: mantiene stabile l'origine e quindi le preferenze locali (es. modalità IPTV/On demand).
    await listen(47821)
  } catch {
    await listen(0)
  }
  localServer = server
  const address = server.address()
  localOrigin = `http://127.0.0.1:${address.port}`
  return `${localOrigin}${LOCAL_PATH}index.html`
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function encodeHost(host) {
  const bytes = new TextEncoder().encode(host)
  let buffer = 0
  let bits = 0
  let output = ''
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xffffffff
    bits += 8
    while (bits >= 5) {
      output += BASE32[(buffer >>> (bits - 5)) & 31]
      bits -= 5
      buffer &= (1 << bits) - 1
    }
  }
  if (bits > 0) output += BASE32[(buffer << (5 - bits)) & 31]
  return output
}

function decodeHost(value) {
  let buffer = 0
  let bits = 0
  const bytes = []
  for (const character of value) {
    const index = BASE32.indexOf(character)
    if (index < 0) throw new Error('Host di streaming non valido')
    buffer = ((buffer << 5) | index) & 0xffffffff
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >>> bits) & 255)
      buffer &= (1 << bits) - 1
    }
  }
  return new TextDecoder().decode(Uint8Array.from(bytes))
}

function proxiedUrl(rawUrl) {
  const url = new URL(rawUrl)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return rawUrl
  return `stream://${url.protocol.slice(0, -1)}.${encodeHost(url.host)}${url.pathname}${url.search}`
}

function streamTarget(requestUrl) {
  const proxy = new URL(requestUrl)
  const separator = proxy.hostname.indexOf('.')
  const scheme = separator > 0 ? proxy.hostname.slice(0, separator) : ''
  const encodedHost = separator > 0 ? proxy.hostname.slice(separator + 1) : ''
  if (!['http', 'https'].includes(scheme) || !encodedHost || proxy.port) {
    throw new Error(`URL di streaming non valido: ${requestUrl}`)
  }
  const host = decodeHost(encodedHost)
  return `${scheme}://${host}${proxy.pathname}${proxy.search}`
}

function responseHeaders(sourceHeaders, target) {
  const headers = new Headers()
  const blocked = new Set([
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
    'content-length',
    'content-encoding',
    'content-security-policy',
    'cross-origin-opener-policy',
    'cross-origin-embedder-policy',
    'cross-origin-resource-policy',
  ])
  sourceHeaders.forEach((value, key) => {
    if (!blocked.has(key.toLowerCase())) headers.set(key, value)
  })
  headers.set('Access-Control-Allow-Origin', '*')
  headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')
  if (target.pathname.toLowerCase().endsWith('.m3u8')) {
    headers.set('Content-Type', 'application/vnd.apple.mpegurl')
    headers.set('Cache-Control', 'no-store')
  }
  return headers
}

async function registerStreamProtocol() {
  protocol.handle('stream', async (request) => {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': request.headers.get('access-control-request-headers') || '*',
          'Access-Control-Max-Age': '600',
        },
      })
    }
    try {
      const targetUrl = streamTarget(request.url)
      const target = new URL(targetUrl)
      if (!['GET', 'HEAD'].includes(request.method)) {
        return new Response('Metodo non consentito', { status: 405 })
      }

      const headers = new Headers(request.headers)
      const customUserAgent = headers.get('x-iptv-user-agent')
      const customReferer = headers.get('x-iptv-referrer')
      const encodedHeaders = headers.get('x-iptv-headers')
      ;['host', 'origin', 'x-iptv-user-agent', 'x-iptv-referrer', 'x-iptv-headers'].forEach((name) => headers.delete(name))
      if (customUserAgent) headers.set('User-Agent', customUserAgent)
      if (customReferer) headers.set('Referer', customReferer)
      if (encodedHeaders) {
        try {
          const custom = JSON.parse(Buffer.from(encodedHeaders, 'base64').toString('utf8'))
          for (const [name, value] of Object.entries(sanitizedHeaders(custom))) headers.set(name, value)
        } catch {
          console.warn('Header M3U non validi ignorati')
        }
      } else {
        for (const [name, value] of Object.entries(streamHeaderOverrides.get(target.host) || {})) headers.set(name, value)
      }

      const upstream = await fetchNode(targetUrl, {
        method: request.method,
        headers: Object.fromEntries(headers),
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      })
      const outputHeaders = responseHeaders(upstream.headers, target)
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get('location')
        if (location) {
          outputHeaders.set('Location', proxiedUrl(new URL(location, targetUrl).href))
        }
      }
      return new Response(request.method === 'HEAD' ? null : upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: outputHeaders,
      })
    } catch (error) {
      console.error('Stream proxy error:', error)
      return new Response(`Impossibile caricare il flusso: ${error.message}`, {
        status: 502,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }
  })
}

async function readLimitedText(resource, label) {
  if (!resource.body) throw new Error(`${label}: risposta vuota`)
  const reader = resource.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_TEXT_BYTES) {
      await reader.cancel()
      throw new Error(`${label}: il file supera il limite di 40 MB`)
    }
    text += decoder.decode(value, { stream: true })
  }
  text += decoder.decode()
  if (!text.trim()) throw new Error(`${label}: il contenuto è vuoto`)
  return text
}

function networkErrorMessage(error) {
  const code = error?.cause?.code || error?.code || ''
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) {
    return 'Impossibile risolvere l’indirizzo del server. Controlla l’URL e la connessione a Internet, poi riprova.'
  }
  if (['UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT', 'TimeoutError', 'AbortError'].includes(code) || error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    return 'Il server non ha risposto in tempo. Verifica che l’indirizzo sia raggiungibile e riprova.'
  }
  if (['ECONNREFUSED', 'ECONNRESET', 'UND_ERR_SOCKET', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code)) {
    return 'Connessione al server non riuscita. Controlla la rete o chiedi al provider se il servizio è attivo.'
  }
  const cause = String(error?.cause?.message || '').toLowerCase()
  if (cause.includes('certificate') || cause.includes('cert')) {
    return 'Il certificato HTTPS del server non è valido o è scaduto.'
  }
  return 'Download della playlist non riuscito. Controlla l’URL e la connessione, poi riprova.'
}

function canRetry(error) {
  const code = error?.cause?.code || error?.code || ''
  return ['ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT', 'ECONNRESET', 'TimeoutError', 'AbortError']
    .includes(code) || ['TimeoutError', 'AbortError'].includes(error?.name)
}

async function fetchText(rawUrl) {
  const url = new URL(rawUrl)
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Sono supportati solo indirizzi HTTP o HTTPS')
  }
  let response
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await fetchNetwork(url, {
        redirect: 'follow',
        cache: 'no-store',
        signal: AbortSignal.timeout(25_000),
        headers: { Accept: 'application/x-mpegurl, application/vnd.apple.mpegurl, text/plain, application/xml, text/xml, */*' },
      })
      break
    } catch (error) {
      lastError = error
      if (attempt === 1 && canRetry(error)) {
        await new Promise((resolve) => setTimeout(resolve, 700))
        continue
      }
      throw new Error(networkErrorMessage(error))
    }
  }
  if (!response) throw new Error(networkErrorMessage(lastError))
  if (!response.ok) throw new Error(`Il server ha risposto con HTTP ${response.status}. Controlla che il link della playlist sia ancora valido.`)
  return readLimitedText(response, 'La risorsa remota')
}

function findMediaUrl(body, baseUrl) {
  const decoded = body
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/')
    .replace(/&amp;/gi, '&')
  const candidates = decoded.match(/(?:https?:\/\/|\/\/)[^\s"'`<>\\]+/gi) || []
  for (const candidate of candidates) {
    const cleaned = candidate.replace(/[),;]+$/, '')
    if (!/\.(m3u8|mpd)(?:[?#]|$)|relinker|manifest|playlist/i.test(cleaned)) continue
    try {
      const resolved = new URL(cleaned, baseUrl)
      if (['http:', 'https:'].includes(resolved.protocol) && resolved.href !== baseUrl) return resolved.href
    } catch {
      // Ignora URL non validi trovati nella pagina.
    }
  }
  return null
}

function fetchWithRetry(transport, url, options, attempts = 2) {
  return (async () => {
    let lastError
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        return await transport(url, options)
      } catch (error) {
        lastError = error
        if (attempt < attempts && canRetry(error)) {
          await new Promise((resolve) => setTimeout(resolve, 300))
          continue
        }
        throw error
      }
    }
    throw lastError
  })()
}

function fetchNetwork(url, options, attempts = 2) {
  return fetchWithRetry(net.fetch.bind(net), url, options, attempts)
}

function fetchNode(url, options, attempts = 2) {
  return fetchWithRetry(fetch, url, options, attempts)
}

function probeRequest(rawUrl, headers) {
  return new Promise((resolve, reject) => {
    let currentUrl = rawUrl
    let settled = false
    let timer = null
    const sanitized = sanitizedHeaders(headers)
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      callback(value)
    }
    const applyHeaders = (targetUrl) => {
      try {
        const target = new URL(targetUrl)
        if (Object.keys(sanitized).length > 0) streamHeaderOverrides.set(target.host, sanitized)
        else streamHeaderOverrides.delete(target.host)
      } catch {
        // URL non valido: nessun override.
      }
    }
    applyHeaders(currentUrl)
    const request = net.request({ method: 'GET', url: currentUrl, redirect: 'manual' })
    timer = setTimeout(() => {
      const error = new Error('Il server non ha risposto in tempo durante l’analisi del flusso')
      error.name = 'TimeoutError'
      finish(reject, error)
      request.abort()
    }, 15_000)
    request.on('redirect', (_statusCode, _method, redirectUrl) => {
      if (settled) return
      try {
        const nextUrl = new URL(redirectUrl, currentUrl)
        if (!['http:', 'https:'].includes(nextUrl.protocol)) {
          finish(reject, new Error('Redirect verso un protocollo non supportato'))
          request.abort()
          return
        }
        currentUrl = nextUrl.href
        applyHeaders(currentUrl)
        request.followRedirect()
      } catch (error) {
        finish(reject, error)
        request.abort()
      }
    })
    request.on('response', (response) => {
      if (settled) {
        response.destroy()
        return
      }
      const rawContentType = response.headers['content-type']
      const contentType = String(Array.isArray(rawContentType) ? rawContentType[0] : rawContentType || '').toLowerCase()
      const statusCode = response.statusCode || 0
      if (contentType.startsWith('video/') || contentType.startsWith('audio/')) {
        finish(resolve, { statusCode, url: currentUrl, contentType, body: '' })
        response.destroy()
        return
      }
      let body = ''
      let received = 0
      const decoder = new TextDecoder('utf-8')
      const finishResponse = () => {
        body += decoder.decode()
        finish(resolve, { statusCode, url: currentUrl, contentType, body })
      }
      response.on('data', (chunk) => {
        if (received >= 131_072) return
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        const remaining = 131_072 - received
        const slice = buffer.subarray(0, remaining)
        body += decoder.decode(slice, { stream: true })
        received += slice.byteLength
        if (received >= 131_072) {
          finishResponse()
          response.destroy()
        }
      })
      response.on('end', finishResponse)
      response.on('error', (error) => finish(reject, error))
    })
    request.on('error', (error) => finish(reject, error))
    request.end()
  })
}

async function probeStream(rawUrl, options = {}, depth = 0) {
  try {
    const url = new URL(rawUrl)
    if (!['http:', 'https:'].includes(url.protocol)) {
      return { format: 'unsupported', error: 'Sono supportati solo flussi HTTP o HTTPS' }
    }
    const headers = {
      Accept: 'application/dash+xml, application/x-mpegurl, application/vnd.apple.mpegurl, video/*, */*',
    }
    for (const [name, value] of Object.entries(sanitizedHeaders(options.headers))) setHeaderValue(headers, name, value)
    const userAgent = options.userAgent || url.searchParams.get('forceUserAgent') || undefined
    if (typeof userAgent === 'string' && userAgent) setHeaderValue(headers, 'User-Agent', userAgent.slice(0, 500))
    if (typeof options.referrer === 'string' && options.referrer) setHeaderValue(headers, 'Referer', options.referrer.slice(0, 2000))
    const response = await probeRequest(url.href, headers)
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return { format: 'unknown', error: `Il flusso ha risposto con HTTP ${response.statusCode}` }
    }
    const responseUrl = response.url || url.href
    const contentType = response.contentType
    const finalPath = new URL(responseUrl).pathname.toLowerCase()
    const body = response.body
    if (contentType.includes('dash+xml') || finalPath.endsWith('.mpd') || /<MPD[\s>]/i.test(body)) {
      return { format: 'dash', finalUrl: responseUrl, contentType, referrer: options.referrer }
    }
    if (contentType.includes('mpegurl') || finalPath.endsWith('.m3u8') || /^#EXTM3U/i.test(body.trim())) {
      return { format: 'hls', finalUrl: responseUrl, contentType, referrer: options.referrer }
    }
    if (contentType.includes('mp2t')) {
      return { format: 'mpegts', finalUrl: responseUrl, contentType, referrer: options.referrer }
    }
    if (contentType.startsWith('video/') || /\.(mp4|webm|ogg|ogv)$/i.test(finalPath)) {
      return { format: 'native', finalUrl: responseUrl, contentType }
    }
    if (contentType.includes('text/html') || /<html[\s>]/i.test(body)) {
      const embedded = findMediaUrl(body, responseUrl)
      if (embedded && depth < 2) {
        return probeStream(embedded, { ...options, userAgent, referrer: responseUrl }, depth + 1)
      }
      return { format: 'html', finalUrl: responseUrl, referrer: responseUrl, contentType }
    }
    return { format: 'unknown', finalUrl: responseUrl, contentType, error: 'Formato del flusso non riconosciuto' }
  } catch (error) {
    console.error('Stream probe error:', error)
    return { format: 'unknown', error: networkErrorMessage(error) }
  }
}

async function readSettings() {
  try {
    const raw = await fs.readFile(SETTINGS_FILE(), 'utf8')
    const settings = JSON.parse(raw)
    return settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {}
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Unable to read app settings:', error)
    return {}
  }
}

async function writeSettings(settings) {
  const file = SETTINGS_FILE()
  const temporary = `${file}.tmp`
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(temporary, JSON.stringify(settings, null, 2), 'utf8')
  await fs.rename(temporary, file)
}

function sanitizeTmdbKey(value) {
  return typeof value === 'string' ? value.trim().slice(0, 120) : ''
}

async function resolveTmdbKey() {
  const environmentKey = sanitizeTmdbKey(process.env.TMDB_API_KEY)
  if (environmentKey) return { key: environmentKey, source: 'env' }
  const settings = await readSettings()
  const settingsKey = sanitizeTmdbKey(settings.tmdbApiKey)
  if (settingsKey) return { key: settingsKey, source: 'settings' }
  if (DEFAULT_TMDB_API_KEY) return { key: DEFAULT_TMDB_API_KEY, source: 'default' }
  return { key: '', source: null }
}

async function settingsInfo() {
  const [keyInfo, settings] = await Promise.all([resolveTmdbKey(), readSettings()])
  return {
    tmdbApiKey: sanitizeTmdbKey(settings.tmdbApiKey),
    tmdbConfigured: Boolean(keyInfo.key),
    tmdbKeySource: keyInfo.source,
  }
}

async function tmdbRequest(endpoint, params) {
  if (typeof endpoint !== 'string' || !/^\/[a-z0-9/_-]+$/i.test(endpoint)) {
    return { ok: false, error: 'Endpoint TMDB non valido' }
  }
  const { key } = await resolveTmdbKey()
  if (!key) {
    return { ok: false, error: 'Chiave API TMDB non configurata. Aggiungila nelle impostazioni.' }
  }
  const query = { api_key: key, language: 'it-IT' }
  for (const [name, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue
    query[name] = String(value)
  }
  const search = new URLSearchParams(query).toString()
  const url = `${TMDB_BASE_URL}${endpoint}?${search}`
  const cacheKey = `${endpoint}?${search.replace(key, 'api_key')}`
  const cached = tmdbCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < TMDB_CACHE_TTL) {
    return { ok: true, data: cached.data }
  }
  try {
    const response = await net.fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 401) return { ok: false, status: 401, error: 'Chiave API TMDB non valida' }
    if (response.status === 404) return { ok: false, status: 404, error: 'Contenuto non trovato su TMDB' }
    if (!response.ok) return { ok: false, status: response.status, error: `TMDB ha risposto con stato ${response.status}` }
    const data = await response.json()
    tmdbCache.set(cacheKey, { data, timestamp: Date.now() })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: `Connessione a TMDB non riuscita: ${error?.message || 'errore di rete'}` }
  }
}

const vodStreamCache = new Map()
const VOD_CACHE_TTL = 5 * 60 * 1000

function providerHeaders(accept) {
  return {
    'User-Agent': app.userAgentFallback || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
    Referer: 'https://vixsrc.to/',
    Origin: 'https://vixsrc.to',
    Accept: accept,
  }
}

async function resolveVodStream(input) {
  const mediaType = input?.mediaType === 'tv' ? 'tv' : 'movie'
  const tmdbId = Number(input?.tmdbId)
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return { ok: false, error: 'Identificativo del contenuto non valido' }
  }
  const season = mediaType === 'tv' ? Math.max(1, Number(input?.season) || 1) : 0
  const episode = mediaType === 'tv' ? Math.max(1, Number(input?.episode) || 1) : 0
  const cacheKey = `${mediaType}:${tmdbId}:${season}:${episode}`

  const cached = vodStreamCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < VOD_CACHE_TTL) return cached.result

  const apiPath = mediaType === 'tv' ? `/api/tv/${tmdbId}/${season}/${episode}?lang=it` : `/api/movie/${tmdbId}?lang=it`
  try {
    const apiResponse = await net.fetch(`https://vixsrc.to${apiPath}`, {
      headers: providerHeaders('application/json, text/plain, */*'),
      signal: AbortSignal.timeout(15_000),
    })
    if (apiResponse.status === 404) {
      return { ok: false, error: 'Contenuto non disponibile sul provider' }
    }
    if (!apiResponse.ok) {
      return { ok: false, error: `Provider non disponibile (HTTP ${apiResponse.status})` }
    }
    const api = await apiResponse.json()
    if (!api || typeof api.src !== 'string' || !api.src) {
      return { ok: false, error: 'Risposta del provider non valida' }
    }
    const embedUrl = new URL(api.src, 'https://vixsrc.to')
    const embedResponse = await net.fetch(embedUrl.href, {
      headers: providerHeaders('text/html,application/xhtml+xml'),
      signal: AbortSignal.timeout(15_000),
    })
    if (!embedResponse.ok) {
      return { ok: false, error: `Player del provider non disponibile (HTTP ${embedResponse.status})` }
    }
    const html = await embedResponse.text()
    const blockStart = html.indexOf('window.masterPlaylist')
    const block = blockStart >= 0 ? html.slice(blockStart, blockStart + 4000) : ''
    const token = /'token'\s*:\s*'([^']+)'/.exec(block)?.[1]
    const expires = /'expires'\s*:\s*'([^']+)'/.exec(block)?.[1]
    const asn = /'asn'\s*:\s*'([^']*)'/.exec(block)?.[1] || ''
    let playlist = /url\s*:\s*'([^']+)'/.exec(block)?.[1]
    if (!playlist) {
      const streamsMatch = /window\.streams\s*=\s*(\[[\s\S]*?\]);/.exec(html)
      if (streamsMatch) {
        try {
          const streams = JSON.parse(streamsMatch[1])
          playlist = (streams.find((stream) => stream.active) || streams[0])?.url
        } catch {
          playlist = undefined
        }
      }
    }
    if (!playlist || !token || !expires) {
      return { ok: false, error: 'Manifest del provider non riconosciuto' }
    }
    const streamUrl = new URL(playlist)
    streamUrl.searchParams.set('token', token)
    streamUrl.searchParams.set('expires', expires)
    if (asn) streamUrl.searchParams.set('asn', asn)
    streamUrl.searchParams.set('cf', '1')

    const result = {
      ok: true,
      url: streamUrl.href,
      referer: 'https://vixsrc.to/',
      expiresAt: Number(expires) * 1000 || undefined,
    }
    vodStreamCache.set(cacheKey, { timestamp: Date.now(), result })
    return result
  } catch (error) {
    return { ok: false, error: `Provider non raggiungibile: ${error?.message || 'errore di rete'}` }
  }
}

function safeExternalUrl(rawUrl) {
  try {
    const url = new URL(rawUrl)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1050,
    minHeight: 680,
    show: false,
    backgroundColor: '#090b10',
    autoHideMenuBar: true,
    title: 'IPTV Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: true,
    },
  })

  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    if (!safeExternalUrl(params.src)) event.preventDefault()
  })

  mainWindow.webContents.on('did-attach-webview', (_event, guest) => {
    guest.setWindowOpenHandler(({ url }) => {
      const safeUrl = safeExternalUrl(url)
      if (safeUrl) void shell.openExternal(safeUrl)
      return { action: 'deny' }
    })
    guest.session.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'fullscreen'))
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('enter-full-screen', () => mainWindow?.webContents.send('window:fullscreen-changed', true))
  mainWindow.on('leave-full-screen', () => mainWindow?.webContents.send('window:fullscreen-changed', false))
  mainWindow.on('closed', () => { mainWindow = null })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const safeUrl = safeExternalUrl(url)
    if (safeUrl) void shell.openExternal(safeUrl)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const isDev = DEV_URL && url.startsWith(DEV_URL)
    const isAppFile = !DEV_URL && localOrigin && url.startsWith(`${localOrigin}/`)
    if (!isDev && !isAppFile) {
      event.preventDefault()
      const safeUrl = safeExternalUrl(url)
      if (safeUrl) void shell.openExternal(safeUrl)
    }
  })

  mainWindow.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'fullscreen'))
  mainWindow.webContents.session.setPermissionCheckHandler((_contents, permission) => permission === 'fullscreen')

  if (DEV_URL) void mainWindow.loadURL(DEV_URL)
  else void mainWindow.loadURL(appStartUrl)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    backend = createBackend({
      filePath: path.join(app.getPath('userData'), 'iptv-desktop.db'),
      legacyDir: app.getPath('userData'),
    })
    await registerAppProtocol()
    await registerStreamProtocol()
    if (process.platform === 'win32') app.setAppUserModelId('app.iptv.desktop.player')

    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const requestHeaders = details.requestHeaders
      let requestHost = ''
      try {
        requestHost = new URL(details.url).hostname
      } catch {
        requestHost = ''
      }
      // Per i flussi IPTV manteniamo la pulizia degli header; il player on demand
      // ha bisogno di Referer e client hints originali per superare i controlli del provider.
      const keepBrowserHeaders = /(^|\.)vixsrc\.to$|(^|\.)vix-content\.net$|(^|\.)vixcloud\.co$/i.test(requestHost)
      if (!keepBrowserHeaders) {
        for (const name of Object.keys(requestHeaders)) {
          const normalized = name.toLowerCase()
          if (normalized === 'origin' || normalized === 'referer' || normalized.startsWith('sec-fetch-') || normalized.startsWith('sec-ch-ua')) {
            delete requestHeaders[name]
          }
        }
      }
      try {
        const overrides = streamHeaderOverrides.get(new URL(details.url).host)
        if (overrides) {
          for (const [name, value] of Object.entries(overrides)) setHeaderValue(requestHeaders, name, value)
        }
      } catch {
        // URL non valido: nessun override.
      }
      callback({ requestHeaders })
    })
    session.defaultSession.webRequest.onBeforeRedirect({ urls: ['http://*/*', 'https://*/*'] }, (details) => {
      try {
        const sourceHost = new URL(details.url).host
        const targetHost = new URL(details.redirectURL).host
        if (sourceHost === targetHost) return
        const overrides = streamHeaderOverrides.get(sourceHost)
        if (!overrides) return
        // Gli header della playlist devono seguire anche il redirect verso il CDN.
        streamHeaderOverrides.set(targetHost, {
          ...(streamHeaderOverrides.get(targetHost) || {}),
          ...overrides,
        })
      } catch {
        // URL non valido: nessun override.
      }
    })
    session.defaultSession.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const responseHeaders = { ...(details.responseHeaders || {}) }
      for (const name of Object.keys(responseHeaders)) {
        const normalized = name.toLowerCase()
        if (normalized === 'access-control-allow-origin'
          || normalized === 'access-control-expose-headers'
          || normalized === 'access-control-allow-credentials') {
          delete responseHeaders[name]
        }
      }
      responseHeaders['Access-Control-Allow-Origin'] = ['*']
      responseHeaders['Access-Control-Expose-Headers'] = ['Content-Length, Content-Range, Accept-Ranges']
      callback({ responseHeaders })
    })

    const authResult = (action) => {
      try {
        return { ok: true, user: action() }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    }

    ipcMain.handle('auth:register', (_event, input) => authResult(() => backend.register(input || {})))
    ipcMain.handle('auth:login', (_event, input) => authResult(() => backend.login(input || {})))
    ipcMain.handle('auth:restore', () => ({ ok: true, user: backend.restore() }))
    ipcMain.handle('auth:logout', () => {
      backend.logout()
      return { ok: true }
    })
    ipcMain.handle('data:load', () => {
      try {
        return { ok: true, data: backend.loadData() }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    })
    ipcMain.handle('data:save', (_event, data) => {
      try {
        backend.saveData(null, data)
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    })
    ipcMain.handle('progress:load', () => {
      try {
        return { ok: true, progress: backend.loadProgress() }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    })
    ipcMain.handle('progress:save', (_event, progress) => {
      try {
        backend.saveProgress(null, progress)
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    })
    ipcMain.handle('media-favorites:load', () => {
      try {
        return { ok: true, items: backend.loadMediaFavorites() }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    })
    ipcMain.handle('media-favorites:save', (_event, items) => {
      try {
        backend.saveMediaFavorites(null, items)
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error?.code || 'unknown' }
      }
    })
    ipcMain.handle('tmdb:request', (_event, endpoint, params) => tmdbRequest(endpoint, params))
    ipcMain.handle('vod:resolve', (_event, input) => resolveVodStream(input || {}))
    ipcMain.handle('settings:load', () => settingsInfo())
    ipcMain.handle('settings:save', async (_event, settings) => {
      const current = await readSettings()
      const key = sanitizeTmdbKey(settings?.tmdbApiKey)
      if (key) current.tmdbApiKey = key
      else delete current.tmdbApiKey
      await writeSettings(current)
      tmdbCache.clear()
      return settingsInfo()
    })
    ipcMain.handle('shell:open-external', (_event, url) => {
      const safeUrl = safeExternalUrl(url)
      if (safeUrl) return shell.openExternal(safeUrl)
      return undefined
    })
    ipcMain.handle('window:fullscreen', (_event, value) => {
      if (mainWindow) mainWindow.setFullScreen(Boolean(value))
      return { ok: true }
    })
    ipcMain.handle('source:fetch-text', async (_event, rawUrl) => {
      try {
        return { ok: true, content: await fetchText(rawUrl) }
      } catch (error) {
        return { ok: false, error: error?.message || 'Download della playlist non riuscito' }
      }
    })
    ipcMain.handle('stream:probe', (_event, rawUrl, options) => probeStream(rawUrl, options))
    ipcMain.handle('stream:set-headers', (_event, rawUrl, headers) => {
      try {
        const url = new URL(rawUrl)
        if (!['http:', 'https:'].includes(url.protocol)) return
        const sanitized = sanitizedHeaders(headers)
        if (Object.keys(sanitized).length > 0) streamHeaderOverrides.set(url.host, sanitized)
        else streamHeaderOverrides.delete(url.host)
      } catch {
        // Ignora richieste di header associate a URL non validi.
      }
    })
    ipcMain.handle('source:pick-m3u', async () => {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Importa playlist M3U',
        filters: [
          { name: 'Playlist M3U', extensions: ['m3u', 'm3u8'] },
          { name: 'Tutti i file', extensions: ['*'] },
        ],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths[0]) return null
      const filePath = result.filePaths[0]
      const stat = await fs.stat(filePath)
      if (stat.size > MAX_TEXT_BYTES) throw new Error('La playlist supera il limite di 40 MB')
      return { name: path.basename(filePath), content: await fs.readFile(filePath, 'utf8') }
    })
    ipcMain.handle('source:pick-epg', async () => {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Importa guida EPG XMLTV',
        filters: [
          { name: 'Guida XMLTV', extensions: ['xml', 'xmltv'] },
          { name: 'Tutti i file', extensions: ['*'] },
        ],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths[0]) return null
      const filePath = result.filePaths[0]
      const stat = await fs.stat(filePath)
      if (stat.size > MAX_TEXT_BYTES) throw new Error('La guida EPG supera il limite di 40 MB')
      const content = await fs.readFile(filePath, 'utf8')
      if (path.extname(filePath).toLowerCase() === '.gz') {
        throw new Error('I file XMLTV compressi .gz non sono supportati in questa versione')
      }
      return { name: path.basename(filePath), content }
    })

    if (!DEV_URL) appStartUrl = await startLocalServer()

    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('before-quit', () => {
  if (localServer) {
    localServer.close()
    localServer = null
  }
  if (backend) {
    backend.close()
    backend = null
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
