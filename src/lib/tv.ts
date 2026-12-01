const TV_CLASS = 'tv'
let installed = false

export function isTvMode(): boolean {
  return document.documentElement.classList.contains(TV_CLASS)
}

export function isAndroidTv(): boolean {
  return document.documentElement.classList.contains('android-tv')
}

function activeModal(): HTMLElement | null {
  const modals = document.querySelectorAll<HTMLElement>('.modal')
  return modals.length > 0 ? modals[modals.length - 1] : null
}

function isVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled')) return false
  if (element.getAttribute('aria-hidden') === 'true') return false
  const style = window.getComputedStyle(element)
  if (style.visibility === 'hidden' || style.display === 'none') return false
  return element.offsetWidth > 1 || element.offsetHeight > 1
}

function candidates(): HTMLElement[] {
  const scope = activeModal() || document
  const nodes = scope.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  )
  return Array.from(nodes).filter(isVisible)
}

function shouldHandleArrow(target: HTMLElement | null, key: string): boolean {
  if (!target) return true
  if (target.closest('[contenteditable="true"]')) return false
  if (target.tagName === 'TEXTAREA') return false
  if (target.tagName === 'SELECT') return false
  if (target.tagName === 'INPUT') {
    const type = (target as HTMLInputElement).type
    if (type === 'range') return key === 'ArrowUp' || key === 'ArrowDown'
    if (['text', 'email', 'password', 'search', 'url', 'tel', 'number'].includes(type)) {
      return key === 'ArrowUp' || key === 'ArrowDown'
    }
  }
  return true
}

function center(element: HTMLElement): { x: number; y: number } {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

export function focusElement(element: HTMLElement): void {
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

export function focusFirst(selector?: string): void {
  const modal = activeModal()
  const scope = modal || document.querySelector<HTMLElement>('.auth-card') || document.body
  const query = selector || 'button:not([disabled]), a[href], input, select'
  const list = Array.from(scope.querySelectorAll<HTMLElement>(query)).filter(isVisible)
  if (list.length === 0) return
  let target: HTMLElement | undefined
  if (modal) {
    target = list[0]
  } else if (document.querySelector('.auth-card')) {
    target = list.find((element) => element.matches('input[type="email"]')) || list[0]
  } else if (document.documentElement.classList.contains('android-tv')) {
    target = document.querySelector<HTMLElement>('.tv-nav button.is-active')
      || document.querySelector<HTMLElement>('.tv-nav button')
      || document.querySelector<HTMLElement>('.vod-hero-actions .button--primary')
      || list.find((element) => element.matches('.vod-card'))
      || list[0]
  } else {
    target = list.find((element) => element.matches('.vod-card, .main-nav .is-active, .channel-row'))
      || list.find((element) => element.matches('.main-nav button'))
      || list[0]
  }
  if (target) focusElement(target)
}

function rectOf(element: HTMLElement): DOMRect {
  return element.getBoundingClientRect()
}

function horizontalDistance(a: DOMRect, b: DOMRect): number {
  if (b.left > a.right) return b.left - a.right
  if (b.right < a.left) return a.left - b.right
  return 0
}

function verticalOverlap(a: DOMRect, b: DOMRect): number {
  return Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
}

function findNext(current: HTMLElement, direction: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
  const from = rectOf(current)
  const all = candidates().filter((element) => element !== current && !current.contains(element) && !element.contains(current))

  if (direction === 'left' || direction === 'right') {
    const sameRow = all.filter((element) => {
      const rect = rectOf(element)
      return verticalOverlap(from, rect) > Math.min(from.height, rect.height) * 0.5
    })
    const pool = sameRow.length > 0 ? sameRow : all
    let best: { element: HTMLElement; score: number } | null = null
    for (const element of pool) {
      const rect = rectOf(element)
      const dx = (rect.left + rect.width / 2) - (from.left + from.width / 2)
      if (direction === 'left' ? dx >= -2 : dx <= 2) continue
      const score = Math.abs(dx) + Math.abs((rect.top + rect.height / 2) - (from.top + from.height / 2)) * 3
      if (!best || score < best.score) best = { element, score }
    }
    if (best) return best.element
  } else {
    // Navigazione a righe: prima la riga adiacente, poi l'elemento più allineato.
    const rows = new Map<number, HTMLElement[]>()
    for (const element of all) {
      const rect = rectOf(element)
      const key = Math.round(rect.top / 24)
      const list = rows.get(key) || []
      list.push(element)
      rows.set(key, list)
    }
    let targetRow: { top: number; elements: HTMLElement[] } | null = null
    for (const elements of rows.values()) {
      const top = Math.min(...elements.map((element) => rectOf(element).top))
      if (direction === 'up' && top >= from.top - 4) continue
      if (direction === 'down' && top <= from.top + from.height - 8) continue
      if (!targetRow
        || (direction === 'up' ? top > targetRow.top : top < targetRow.top)) {
        targetRow = { top, elements }
      }
    }
    if (targetRow) {
      let best: { element: HTMLElement; score: number } | null = null
      for (const element of targetRow.elements) {
        const rect = rectOf(element)
        const overlap = horizontalDistance(from, rect)
        const centerDelta = Math.abs((rect.left + rect.width / 2) - (from.left + from.width / 2))
        const score = overlap * 2 + centerDelta
        if (!best || score < best.score) best = { element, score }
      }
      if (best) return best.element
    }
  }

  // Fallback geometrico per layout misti e modali.
  const fromCenter = center(current)
  let best: { element: HTMLElement; score: number } | null = null
  for (const element of all) {
    const rect = rectOf(element)
    const to = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    const dx = to.x - fromCenter.x
    const dy = to.y - fromCenter.y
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
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    const target = event.target as HTMLElement | null
    if (!shouldHandleArrow(target, event.key)) return

    const current = (target && target !== document.body ? target : document.activeElement) as HTMLElement | null
    if (!current || current === document.body) {
      event.preventDefault()
      focusFirst()
      return
    }
    const direction = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : event.key === 'ArrowLeft' ? 'left' : 'right'
    const next = findNext(current, direction)
    if (next) {
      event.preventDefault()
      focusElement(next)
    } else if (activeModal()) {
      // Trap del focus dentro al modale: non uscire mai sui controlli dietro.
      event.preventDefault()
    }
  }, true)

  window.addEventListener('iptv:focus-first', () => {
    window.setTimeout(() => focusFirst(), 80)
  })

  document.addEventListener('focusin', (event) => {
    const element = event.target as HTMLElement | null
    if (element && isTvMode()) element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })

  const observer = new MutationObserver(() => {
    const modal = activeModal()
    if (modal && !modal.contains(document.activeElement)) {
      window.setTimeout(() => focusFirst(), 60)
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })

  window.setTimeout(() => focusFirst(), 900)

  if (isAndroidTv()) {
    let lastInteraction = Date.now()
    window.addEventListener('keydown', () => { lastInteraction = Date.now() }, true)
    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      const hero = document.querySelector<HTMLElement>('.vod-hero-actions .button--primary')
      const active = document.activeElement as HTMLElement | null
      if (hero && active && active.closest('.tv-nav') && Date.now() - lastInteraction > 1400) {
        focusElement(hero)
        window.clearInterval(timer)
        return
      }
      if (attempts >= 3) window.clearInterval(timer)
    }, 1600)
  }
}
