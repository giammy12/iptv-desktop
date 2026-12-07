import type { MediaType } from '../types'
import {
  discover,
  mediaGenres,
  searchMulti,
  tmdb,
  type MediaCard,
  type TmdbGenre,
  type TmdbListResponse,
  type TmdbMedia,
} from './tmdb'

/**
 * Ricerca "intelligente" del catalogo.
 *
 * Oltre alla ricerca per titolo (`/search/multi`) usa:
 *  - i generi TMDB riconosciuti nel testo ("azione", "horror", "guerra"…);
 *  - i *keyword* TMDB (`/search/keyword` + `/discover?with_keywords=`), che
 *    descrivono gli argomenti dei film: così "zombie", "terremoti" o
 *    "viaggio nel tempo" trovano titoli attinenti anche se la parola non
 *    compare nel titolo.
 *
 * TMDB indicizza i keyword in inglese: le ricerche in italiano vengono prima
 * tradotte con un dizionario curato dei concetti cinematografici più richiesti,
 * mentre il testo originale resta sempre il fallback.
 */

export interface SmartSearchResult {
  cards: MediaCard[]
  /** Generi riconosciuti nella query. */
  genres: TmdbGenre[]
  /** Nomi dei keyword TMDB effettivamente usati. */
  keywords: string[]
}

interface KeywordHit {
  id: number
  name: string
}

const IT_TO_EN_CONCEPTS: Array<{ pattern: RegExp; terms: string[] }> = [
  { pattern: /viagg\w* nel tempo|macchina del tempo|nel futuro/, terms: ['time travel', 'time machine'] },
  { pattern: /zombi/, terms: ['zombie', 'zombie apocalypse'] },
  { pattern: /vampir/, terms: ['vampire'] },
  { pattern: /licantrop|werewolf|uomo lupo/, terms: ['werewolf'] },
  { pattern: /fantasm|spiriti/, terms: ['ghost', 'haunted house'] },
  { pattern: /esorcis|demoni|demonio/, terms: ['exorcism', 'demon'] },
  { pattern: /streghe|strega|witchcraft/, terms: ['witch', 'witchcraft'] },
  { pattern: /magia|mago|maghi/, terms: ['magic', 'wizard'] },
  { pattern: /draghi|drago/, terms: ['dragon'] },
  { pattern: /dinosauri|dinosauro|jurassic/, terms: ['dinosaur'] },
  { pattern: /alien|extraterrestre|invasione/, terms: ['alien invasion', 'alien', 'extraterrestrial'] },
  { pattern: /robot|androide|intelligenza artificiale/, terms: ['robot', 'artificial intelligence', 'android'] },
  { pattern: /apocaliss|fine del mondo|post apocalitt/, terms: ['apocalypse', 'post-apocalyptic future', 'end of the world'] },
  { pattern: /pandemi|epidemi|virus|contagio|quaranten/, terms: ['pandemic', 'virus', 'outbreak', 'epidemic'] },
  { pattern: /terremot|sisma/, terms: ['earthquake', 'natural disaster'] },
  { pattern: /tsunami|maremoto/, terms: ['tsunami', 'natural disaster'] },
  { pattern: /vulcan|eruzioni/, terms: ['volcano', 'eruption'] },
  { pattern: /alluvion|inondazion|diluvio/, terms: ['flood', 'natural disaster'] },
  { pattern: /meteor|asteroide|cometa/, terms: ['meteor', 'asteroid', 'extinction-level event'] },
  { pattern: /catastrof|disastro naturale/, terms: ['disaster', 'natural disaster'] },
  { pattern: /guerra|bellico|battagli/, terms: ['war', 'war epic', 'battle'] },
  { pattern: /seconda guerra/, terms: ['world war ii'] },
  { pattern: /prima guerra/, terms: ['world war i'] },
  { pattern: /nuclear|atomica|bomba atomica/, terms: ['nuclear war', 'nuclear'] },
  { pattern: /spia|spionaggio|agente segreto/, terms: ['spy', 'espionage'] },
  { pattern: /serial killer|assassini seriali/, terms: ['serial killer'] },
  { pattern: /rapina|furto|ladri|bancariot/, terms: ['heist', 'bank robbery', 'robbery'] },
  { pattern: /mafia|gangster|camorra/, terms: ['organized crime', 'mafia', 'gangster'] },
  { pattern: /prigione|carcere|evasione/, terms: ['prison', 'prison escape'] },
  { pattern: /sopravviss|sopravviv|isola deserta|naufragio/, terms: ['survival', 'stranded'] },
  { pattern: /supereroi|supereroe/, terms: ['superhero', 'superpower'] },
  { pattern: /spaziale|astronauta|navicella|missile spaziale/, terms: ['space', 'space travel', 'astronaut'] },
  { pattern: /distopia|dittatura|totalitar/, terms: ['dystopia', 'totalitarian regime'] },
  { pattern: /commedia romantica|romantico|innamorat/, terms: ['romantic comedy', 'love story', 'romance'] },
  { pattern: /matrimonio/, terms: ['wedding', 'romance'] },
  { pattern: /amicizia|amici/, terms: ['friendship', 'friends'] },
  { pattern: /famiglia/, terms: ['family', 'family drama'] },
  { pattern: /scuola|adolesc|ragazzi/, terms: ['high school', 'coming of age', 'teenager'] },
  { pattern: /calcio|sport|pugilat|boxe|basket/, terms: ['sport', 'boxing', 'underdog'] },
  { pattern: /musica|band rock|cantant/, terms: ['music', 'rock and roll', 'musician'] },
  { pattern: /chef|cucina|ristorante/, terms: ['food', 'chef', 'cooking'] },
  { pattern: /montagna|alpinis|scalata/, terms: ['mountain', 'mountain climbing'] },
  { pattern: /oceano|nave|sottomarino|pirati|pirata/, terms: ['ocean', 'ship', 'pirate', 'submarine'] },
  { pattern: /deserto/, terms: ['desert'] },
  { pattern: /giungla|foresta/, terms: ['jungle', 'wilderness'] },
  { pattern: /caccia|cacciatore/, terms: ['hunting', 'hunter'] },
  { pattern: /poliziott|indagine|omicidio|giallo|detective/, terms: ['police', 'murder', 'detective', 'whodunit'] },
  { pattern: /processo|avvocato|tribunale/, terms: ['court', 'lawyer', 'justice'] },
  { pattern: /politica|presidente|congiura/, terms: ['politics', 'political thriller', 'conspiracy'] },
  { pattern: /avventura|esplorazion/, terms: ['adventure', 'journey'] },
  { pattern: /natale|babbo natale/, terms: ['christmas', 'holiday'] },
  { pattern: /cani|cane|animali|gatto/, terms: ['dog', 'animal', 'cat'] },
  { pattern: /bambini|bambino/, terms: ['child', 'children'] },
  { pattern: /mostri|mostro|kaiju|godzilla/, terms: ['monster', 'creature feature', 'kaiju', 'giant monster'] },
  { pattern: /slasher|massacr/, terms: ['slasher', 'masked killer'] },
  { pattern: /casa infestata|infestata/, terms: ['haunted house'] },
  { pattern: /fuga|inseguimento|in fuga/, terms: ['on the run', 'chase'] },
  { pattern: /mistero|enigma/, terms: ['mystery', 'puzzle'] },
  { pattern: /comico|divertente/, terms: ['comedy', 'buddy comedy'] },
  { pattern: /drammatico|lacrim|triste/, terms: ['tearjerker', 'drama'] },
  { pattern: /storia vera|biografico/, terms: ['based on a true story', 'biography'] },
  { pattern: /truffa|soldi|ricchezza/, terms: ['money', 'con artist'] },
  { pattern: /morte|funerale/, terms: ['death', 'grief'] },
  { pattern: /infetti|infetto/, terms: ['infected'] },
  { pattern: /corsa|automobilis|formula/, terms: ['racing', 'car race'] },
  { pattern: /galassia/, terms: ['galaxy', 'space'] },
  { pattern: /spionaggio militare|resistenza/, terms: ['espionage', 'resistance'] },
]

export function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function dedupeCards(cards: MediaCard[]): MediaCard[] {
  const seen = new Set<string>()
  const result: MediaCard[] = []
  for (const card of cards) {
    const key = `${card.mediaType}-${card.id}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(card)
  }
  return result
}

function matchesGenre(normalizedQuery: string, genreName: string): boolean {
  const name = normalizeQuery(genreName)
  if (!name) return false
  return new RegExp(`(^| )${escapeRegex(name)}( |$)`).test(normalizedQuery)
}

export function genreMatch(normalizedQuery: string, genreName: string): boolean {
  return matchesGenre(normalizedQuery, genreName)
}

export function englishConceptsFor(query: string): string[] {
  return englishTermsFor(query)
}

function englishTermsFor(query: string): string[] {
  const normalized = normalizeQuery(query)
  const terms: string[] = []
  for (const entry of IT_TO_EN_CONCEPTS) {
    if (entry.pattern.test(normalized)) terms.push(...entry.terms)
  }
  return [...new Set(terms)]
}

function rankKeywordHits(hits: KeywordHit[]): KeywordHit[] {
  const preferred = [
    'zombie', 'zombie apocalypse', 'time travel', 'earthquake', 'pandemic',
    'natural disaster', 'war', 'heist', 'serial killer', 'alien invasion',
    'survival', 'space', 'dinosaur', 'vampire', 'superhero',
    'post-apocalyptic future', 'slasher', 'detective', 'christmas', 'pirate',
  ]
  return [...hits].sort((left, right) => {
    const leftPreferred = preferred.indexOf(left.name.toLowerCase())
    const rightPreferred = preferred.indexOf(right.name.toLowerCase())
    const leftRank = leftPreferred >= 0 ? leftPreferred : 99
    const rightRank = rightPreferred >= 0 ? rightPreferred : 99
    if (leftRank !== rightRank) return leftRank - rightRank
    return left.name.length - right.name.length
  })
}

function toTypedCards(items: TmdbMedia[] | undefined, fallbackType?: MediaType, onlyType?: MediaType | null): MediaCard[] {
  const cards: MediaCard[] = []
  for (const item of items || []) {
    const mediaType = item.media_type === 'movie' ? 'movie' : item.media_type === 'tv' ? 'tv' : fallbackType
    if (!mediaType) continue
    if (onlyType && mediaType !== onlyType) continue
    if (!item.id || (!item.title && !item.name)) continue
    cards.push({
      id: item.id,
      mediaType,
      title: item.title || item.name || 'Senza titolo',
      year: (item.release_date || item.first_air_date || '').slice(0, 4) || undefined,
      rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average : undefined,
      poster: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : undefined,
      backdrop: item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined,
      overview: item.overview || undefined,
    })
  }
  return cards
}

async function keywordSearch(query: string): Promise<KeywordHit[]> {
  try {
    const response = await tmdb<{ results?: KeywordHit[] }>('/search/keyword', { query, page: 1 })
    return response.results || []
  } catch {
    return []
  }
}

/** Cerca per argomento/parola chiave, generi e titolo, unendo i risultati. */
export async function smartSearch(query: string, options?: { mediaType?: MediaType }): Promise<SmartSearchResult> {
  const trimmed = query.trim()
  if (trimmed.length < 2) return { cards: [], genres: [], keywords: [] }
  const wanted = options?.mediaType ?? null
  const normalized = normalizeQuery(trimmed)
  const contentTypes: MediaType[] = wanted ? [wanted] : ['movie', 'tv']

  const [movieGenres, tvGenres, titleResults] = await Promise.allSettled([
    wanted && wanted !== 'movie' ? Promise.resolve<{ genres?: TmdbGenre[] }>({}) : mediaGenres('movie'),
    wanted && wanted !== 'tv' ? Promise.resolve<{ genres?: TmdbGenre[] }>({}) : mediaGenres('tv'),
    searchMulti(trimmed),
  ])

  const genrePool: TmdbGenre[] = []
  if (movieGenres.status === 'fulfilled') genrePool.push(...(movieGenres.value.genres || []))
  if (tvGenres.status === 'fulfilled') genrePool.push(...(tvGenres.value.genres || []))
  const matchedGenres = genrePool.filter((genre) => matchesGenre(normalized, genre.name))

  // Keyword: prima con il testo originale, poi con i concetti tradotti in inglese.
  // Si tengono solo i keyword pertinenti alla query, per non allargare troppo l'OR.
  const keywordNames = new Set<string>()
  const keywordIds: number[] = []
  const relevant = (hits: KeywordHit[], needle: string): KeywordHit[] => {
    const target = normalizeQuery(needle)
    const matches = hits.filter((hit) => {
      const name = normalizeQuery(hit.name)
      return name.length >= 3 && (name.includes(target) || target.includes(name))
    })
    return (matches.length > 0 ? matches : hits.slice(0, 2)).slice(0, 5)
  }
  const collect = (hits: KeywordHit[]) => {
    for (const hit of hits) {
      if (keywordNames.has(hit.name)) continue
      keywordNames.add(hit.name)
      keywordIds.push(hit.id)
    }
  }
  collect(relevant(rankKeywordHits(await keywordSearch(trimmed)), trimmed))

  const englishTerms = englishTermsFor(trimmed)
  for (const term of englishTerms.slice(0, 4)) {
    collect(relevant(rankKeywordHits(await keywordSearch(term)), term))
  }

  const allKeywordIds = [...new Set(keywordIds)].slice(0, 12)
  const allKeywordNames = [...new Set(keywordNames)].slice(0, 6)

  const searches: Array<Promise<MediaCard[]>> = []
  // 1. Titoli che contengono le parole della query (e dei concetti tradotti).
  searches.push(Promise.resolve(toTypedCards(titleResults.status === 'fulfilled' ? titleResults.value.results : [], wanted ?? undefined, wanted)))
  for (const term of englishTerms.slice(0, 3)) {
    searches.push(searchMulti(term).then((response) => toTypedCards(response.results, wanted ?? undefined, wanted)).catch(() => []))
  }
  // 2. Argomento: discover con i keyword TMDB (OR fra i termini).
  if (allKeywordIds.length > 0) {
    for (const type of contentTypes) {
      searches.push(
        tmdb<TmdbListResponse>(`/discover/${type}`, {
          with_keywords: allKeywordIds.join('|'),
          sort_by: 'popularity.desc',
          include_adult: 'false',
          page: 1,
        }).then((response) => toTypedCards(response.results, type, wanted)).catch(() => []),
      )
    }
  }
  // 3. Genere riconosciuto nel testo.
  const genreIds = [...new Set(matchedGenres.map((genre) => genre.id))]
  for (const type of contentTypes) {
    for (const genreId of genreIds) {
      searches.push(discover(type, genreId).then((response) => toTypedCards(response.results, type, wanted)).catch(() => []))
    }
  }

  const settled = await Promise.allSettled(searches)
  const ordered: MediaCard[] = []
  for (const result of settled) {
    if (result.status === 'fulfilled') ordered.push(...result.value)
  }

  return {
    cards: dedupeCards(ordered).slice(0, 80),
    genres: matchedGenres,
    keywords: allKeywordNames,
  }
}

/** Descrizione leggibile dei criteri usati, per mostrarla sotto la ricerca. */
export function describeSmartSearch(result: SmartSearchResult): string {
  const parts: string[] = []
  if (result.keywords.length > 0) parts.push(`argomento: ${result.keywords.join(', ')}`)
  if (result.genres.length > 0) parts.push(`genere: ${result.genres.map((genre) => genre.name).join(', ')}`)
  return parts.join(' · ')
}
