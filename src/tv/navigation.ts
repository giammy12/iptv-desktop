/**
 * Motore di navigazione per telecomando (D-pad) dell'esperienza Android TV.
 *
 * Obiettivi:
 *  - spostamenti deterministici fra elementi focusabili ([data-focusable]);
 *  - consapevolezza delle righe (data-focus-row) per uno scorrimento orizzontale fluido;
 *  - memoria della colonna: salendo/scendendo si resta sulla stessa posizione orizzontale;
 *  - centratura automatica dell'elemento a fuoco (scroll verticale della pagina + scroll
 *    orizzontale della riga);
 *  - gestione di OK/Invio, Indietro e dei tasti multimediali.
 *
 * È volutamente basato sul DOM (nessuna registrazione manuale dei nodi): i componenti React
 * marcano semplicemente gli elementi con `data-focusable`. Questo lo rende robusto anche con
 * contenuti caricati in modo pigro (righe TMDB che arrivano dopo).
 */

type Direction = 'up' | 'down' | 'left' | 'right'

const FOCUSABLE_SELECTOR = '[data-focusable]:not([disabled]):not([data-focus-disabled])'
const STANDARD_SELECTOR = 'button:not([disabled]), a[href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let installed = false
let preferredX: number | null = null
let pendingRaf = 0

export interface TvNavigationHandlers {
  /** Richiamato da BACK/Escape. Restituire true se gestito (impedisce l'uscita dall'app). */
  onBack?: () => boolean
  /** Richiamato dai tasti Play/Pausa dei telecomandi. */
  onPlayPause?: () => void
}

let handlers: TvNavigationHandlers = {}

export function setTvNavigationHandlers(next: TvNavigationHandlers): void {
  handlers = next
}

function isVisible(element: HTMLElement): boolean {
  if (element.getAttribute('aria-hidden') === 'true') return false
  const rect = element.getBoundingClientRect()
  if (rect.width < 2 && rect.height < 2) return false
  const style = window.getComputedStyle(element)
  if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false
  return true
}

function scope(): ParentNode {
  const overlay = document.querySelector<HTMLElement>('[data-focus-overlay]')
  return overlay || document
}

function focusables(): HTMLElement[] {
  const root = scope()
  const list = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible)
  if (list.length > 0) return list
  // Schermate non specifiche per la TV (es. login): usa gli elementi interattivi standard.
  return Array.from(root.querySelectorAll<HTMLElement>(STANDARD_SELECTOR)).filter(isVisible)
}

function rectOf(element: HTMLElement): DOMRect {
  return element.getBoundingClientRect()
}

function centerX(rect: DOMRect): number {
  return rect.left + rect.width / 2
}

function centerY(rect: DOMRect): number {
  return rect.top + rect.height / 2
}

function rowOf(element: HTMLElement): HTMLElement | null {
  return element.closest<HTMLElement>('[data-focus-row]')
}

const SCROLL_OVERFLOWS = /(auto|scroll)/

function isScrollableY(node: HTMLElement, style: CSSStyleDeclaration): boolean {
  return SCROLL_OVERFLOWS.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1
}

function isScrollableX(node: HTMLElement, style: CSSStyleDeclaration): boolean {
  return SCROLL_OVERFLOWS.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1
}

/**
 * Scorre tutti i contenitori scrollabili che circondano l'elemento (dal più
 * vicino al più esterno) fino a portarlo completamente in vista. Niente
 * scorciatoie: la griglia dei risultati di ricerca e i rail orizzontali hanno
 * spesso contenitori annidati, e ognuno deve contribuire allo scorrimento.
 */
function scrollContainersTo(element: HTMLElement): void {
  let node: HTMLElement | null = element.parentElement
  while (node instanceof HTMLElement) {
    const style = window.getComputedStyle(node)
    if (isScrollableY(node, style)) {
      const container = node.getBoundingClientRect()
      const rect = element.getBoundingClientRect()
      const margin = Math.min(56, container.height / 4)
      const fullyVisible = rect.top >= container.top + margin && rect.bottom <= container.bottom - margin
      if (!fullyVisible) {
        const delta = (rect.top + rect.height / 2) - (container.top + container.height / 2)
        if (Math.abs(delta) > 4) node.scrollTop += delta
      }
    }
    if (isScrollableX(node, style)) {
      const container = node.getBoundingClientRect()
      const rect = element.getBoundingClientRect()
      const margin = Math.min(64, container.width / 6)
      const fullyVisible = rect.left >= container.left + margin && rect.right <= container.right - margin
      if (!fullyVisible) {
        const delta = (rect.left + rect.width / 2) - (container.left + container.width / 2)
        if (Math.abs(delta) > 4) node.scrollLeft += delta
      }
    }
    node = node.parentElement
  }
}

/**
 * Sposta a fuoco e centra l'elemento in tutti i contenitori scrollabili
 * (pagina in verticale, riga in orizzontale, griglia dei risultati, colonne).
 * Lo scorrimento è ISTANTANEO: su hardware TV debole (Fire TV) animazioni
 * multiple a ogni pressione del telecomando generavano lag evidente.
 */
export function focusElement(element: HTMLElement, opts: { keepPreferred?: boolean } = {}): void {
  if (!opts.keepPreferred) preferredX = centerX(rectOf(element))
  element.focus({ preventScroll: true })
  scrollContainersTo(element)
}

function current(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null
  if (!active || active === document.body) return null
  if (!isVisible(active)) return null
  if (active.matches(FOCUSABLE_SELECTOR)) return active
  if (active.matches(STANDARD_SELECTOR)) return active
  return null
}

function sameRow(a: HTMLElement, b: HTMLElement): boolean {
  const ra = rowOf(a)
  const rb = rowOf(b)
  if (ra && rb) return ra === rb
  // Nessuna riga esplicita: considerali sulla stessa riga se si sovrappongono in verticale.
  const rectA = rectOf(a)
  const rectB = rectOf(b)
  const overlap = Math.min(rectA.bottom, rectB.bottom) - Math.max(rectA.top, rectB.top)
  return overlap > Math.min(rectA.height, rectB.height) * 0.5
}

function findHorizontal(from: HTMLElement, direction: 'left' | 'right'): HTMLElement | null {
  const fromRect = rectOf(from)
  const fromX = centerX(fromRect)
  let best: { el: HTMLElement; score: number } | null = null
  for (const el of focusables()) {
    if (el === from) continue
    const rect = rectOf(el)
    const dx = centerX(rect) - fromX
    if (direction === 'left' && dx >= -2) continue
    if (direction === 'right' && dx <= 2) continue
    const inRow = sameRow(from, el)
    // Preferisci fortemente elementi sulla stessa riga; penalizza il salto di riga.
    const dy = Math.abs(centerY(rect) - centerY(fromRect))
    const score = Math.abs(dx) + dy * (inRow ? 0.2 : 6)
    if (!best || score < best.score) best = { el, score }
  }
  return best?.el || null
}

function findVertical(from: HTMLElement, direction: 'up' | 'down'): HTMLElement | null {
  const fromRect = rectOf(from)
  const anchorX = preferredX ?? centerX(fromRect)
  const fromY = centerY(fromRect)
  const candidates: Array<{ el: HTMLElement; rect: DOMRect }> = []
  for (const el of focusables()) {
    if (el === from) continue
    const rect = rectOf(el)
    const dy = centerY(rect) - fromY
    if (direction === 'up' && dy >= -4) continue
    if (direction === 'down' && dy <= 4) continue
    candidates.push({ el, rect })
  }
  if (candidates.length === 0) return null
  // Trova la "distanza di riga" minima (quanto è vicina verticalmente la riga più vicina).
  let nearestGap = Infinity
  for (const c of candidates) {
    const gap = direction === 'up'
      ? fromRect.top - c.rect.bottom
      : c.rect.top - fromRect.bottom
    const effective = gap < 0 ? Math.abs(centerY(c.rect) - fromY) : gap
    if (effective < nearestGap) nearestGap = effective
  }
  let best: { el: HTMLElement; score: number } | null = null
  for (const c of candidates) {
    const gap = direction === 'up'
      ? fromRect.top - c.rect.bottom
      : c.rect.top - fromRect.bottom
    const effective = gap < 0 ? Math.abs(centerY(c.rect) - fromY) : gap
    // Resta sulla riga verticalmente più vicina.
    const rowPenalty = Math.max(0, effective - nearestGap) * 4
    const dx = Math.abs(centerX(c.rect) - anchorX)
    const score = dx + rowPenalty
    if (!best || score < best.score) best = { el: c.el, score }
  }
  return best?.el || null
}

function move(direction: Direction): boolean {
  const from = current()
  if (!from) {
    focusInitial()
    return true
  }
  const next = direction === 'left' || direction === 'right'
    ? findHorizontal(from, direction)
    : findVertical(from, direction)
  if (!next) return false
  focusElement(next, { keepPreferred: direction === 'up' || direction === 'down' })
  return true
}

/** Mette a fuoco un punto di partenza sensato (nav attiva, hero, prima card). */
export function focusInitial(): void {
  const preferred = scope().querySelector<HTMLElement>('[data-focus-initial]')
  if (preferred && isVisible(preferred)) {
    focusElement(preferred)
    return
  }
  const active = scope().querySelector<HTMLElement>('[data-focusable].is-active')
  if (active && isVisible(active)) {
    focusElement(active)
    return
  }
  const list = focusables()
  if (list.length > 0) focusElement(list[0])
}

const ARROWS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

function onKeyDown(event: KeyboardEvent): void {
  if (!document.documentElement.classList.contains('tv-app')) return
  const target = event.target as HTMLElement | null
  // I campi testo (quando aperti) gestiscono da soli i tasti.
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && target.getAttribute('data-focus-text') === 'true') {
    if (event.key === 'Escape' || event.key === 'GoBack' || event.key === 'BrowserBack') {
      target.blur()
      event.preventDefault()
    }
    return
  }

  const key = event.key

  if (key === 'Enter' || key === 'OK' || key === 'Select') {
    const el = current()
    if (!el) return
    // Sui campi di testo lascia che il WebView apra la tastiera di sistema.
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.focus()
      return
    }
    event.preventDefault()
    el.click()
    return
  }

  if (key === 'Escape' || key === 'GoBack' || key === 'BrowserBack' || key === 'Backspace') {
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && key === 'Backspace') return
    if (handlers.onBack) {
      const handled = handlers.onBack()
      if (handled) event.preventDefault()
    }
    return
  }

  if (key === 'MediaPlayPause' || key === 'MediaPlay' || key === 'MediaPause' || key === ' ' || key === 'Spacebar') {
    if (handlers.onPlayPause) {
      handlers.onPlayPause()
      event.preventDefault()
    }
    return
  }

  const direction = ARROWS[key]
  if (!direction) return
  event.preventDefault()
  move(direction)
}

export function installTvNavigation(): void {
  if (installed) return
  installed = true
  document.documentElement.classList.add('tv-app')
  // Gestore principale in cattura: vince su qualsiasi altro listener globale.
  window.addEventListener('keydown', onKeyDown, true)

  // Quando compare un overlay (dialog) o cambia schermata, riporta il focus dentro.
  const observer = new MutationObserver(() => {
    if (pendingRaf) return
    pendingRaf = window.requestAnimationFrame(() => {
      pendingRaf = 0
      const active = document.activeElement as HTMLElement | null
      const overlay = document.querySelector<HTMLElement>('[data-focus-overlay]')
      if (overlay && (!active || !overlay.contains(active))) {
        focusInitial()
      } else if (!active || active === document.body || !active.matches(FOCUSABLE_SELECTOR)) {
        focusInitial()
      }
    })
  })
  observer.observe(document.body, { childList: true, subtree: true })
}

/** Riporta il focus all'inizio dopo un cambio di schermata. Da chiamare in un effetto React. */
export function resetTvFocus(delay = 60): void {
  window.setTimeout(() => focusInitial(), delay)
}
