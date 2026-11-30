const TV_CLASS = 'tv'
let installed = false

export function isTvMode(): boolean {
  return document.documentElement.classList.contains(TV_CLASS)
}

function isNativeControl(element: Element | null): boolean {
  return Boolean(element?.closest('input, textarea, select, [contenteditable="true"]'))
}

function isVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled')) return false
  if (element.getAttribute('aria-hidden') === 'true') return false
  const style = window.getComputedStyle(element)
  if (style.visibility === 'hidden' || style.display === 'none') return false
  return element.offsetWidth > 1 || element.offsetHeight > 1
}

function candidates(): HTMLElement[] {
  const nodes = document.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  )
  return Array.from(nodes).filter(isVisible)
}

function center(element: HTMLElement): { x: number; y: number; width: number; height: number } {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height }
}

export function focusElement(element: HTMLElement): void {
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

export function focusFirst(selector = 'button:not([disabled]), a[href], input, select'): void {
  const scope = document.querySelector<HTMLElement>('.modal, .auth-card, .app-shell') || document.body
  const list = Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter(isVisible)
  const preferred = list.find((element) => element.matches('.auth-submit, .vod-card, .playlist-item.is-active, .main-nav .is-active'))
  const target = preferred || list[0]
  if (target) focusElement(target)
}

function findNext(current: HTMLElement, direction: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
  const from = center(current)
  let best: { element: HTMLElement; score: number } | null = null
  for (const element of candidates()) {
    if (element === current || current.contains(element) || element.contains(current)) continue
    const to = center(element)
    const dx = to.x - from.x
    const dy = to.y - from.y
    let primary = 0
    let secondary = 0
    if (direction === 'left') {
      if (dx >= -4) continue
      primary = -dx
      secondary = Math.abs(dy)
    } else if (direction === 'right') {
      if (dx <= 4) continue
      primary = dx
      secondary = Math.abs(dy)
    } else if (direction === 'up') {
      if (dy >= -4) continue
      primary = -dy
      secondary = Math.abs(dx)
    } else {
      if (dy <= 4) continue
      primary = dy
      secondary = Math.abs(dx)
    }
    const score = primary + secondary * 2.4
    if (!best || score < best.score) best = { element, score }
  }
  return best?.element || null
}

export function installTvMode(): void {
  if (installed) return
  installed = true
  document.documentElement.classList.add(TV_CLASS)

  window.addEventListener('keydown', (event) => {
    if (!document.documentElement.classList.contains(TV_CLASS)) return
    const target = event.target as HTMLElement | null
    if (event.key === 'F5') return
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    if (isNativeControl(target)) return
    if (target?.tagName === 'INPUT') return

    const current = (target && target !== document.body ? target : document.activeElement) as HTMLElement | null
    if (!current || current === document.body) {
      event.preventDefault()
      focusFirst()
      return
    }
    const next = findNext(current, event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : event.key === 'ArrowLeft' ? 'left' : 'right')
    if (next) {
      event.preventDefault()
      focusElement(next)
    }
  }, true)

  window.addEventListener('iptv:focus-first', () => {
    window.setTimeout(() => focusFirst(), 80)
  })

  window.setTimeout(() => focusFirst(), 900)
}
