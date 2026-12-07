export type FullscreenMode = 'none' | 'element' | 'window'

/**
 * Attiva lo schermo intero sull'elemento del player. In Electron il percorso
 * preferito è la Fullscreen API (il video riempie il monitor e Esc funziona
 * sempre); se il sistema la nega usiamo il fullscreen della finestra come
 * ripiego, mantenendo i controlli dell'app.
 */
export async function enterPlayerFullscreen(element: HTMLElement): Promise<FullscreenMode> {
  // In Electron la fullscreen della finestra è più affidabile della Fullscreen
  // API: ripristina esattamente i limiti precedenti quando si esce e non lascia
  // la finestra ridimensionata. Lo stage viene comunque esteso a tutto schermo.
  if (window.iptv?.desktopShell && typeof window.iptv.setWindowFullscreen === 'function') {
    try {
      const result = await window.iptv.setWindowFullscreen(true)
      if (result?.ok !== false) return 'window'
    } catch {
      // Prova con la Fullscreen API qui sotto.
    }
  }
  try {
    if (typeof element.requestFullscreen === 'function') {
      await element.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)
      return 'element'
    }
  } catch {
    // Fallthrough: alcuni ambienti embedded negano la Fullscreen API.
  }
  try {
    await window.iptv?.setWindowFullscreen?.(true)
  } catch {
    // Se anche la finestra rifiuta, il player resta in modalità teatro.
  }
  return 'window'
}

/** Esce dallo schermo intero, sia esso dell'elemento sia della finestra. */
export async function exitPlayerFullscreen(mode: FullscreenMode): Promise<void> {
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen()
    } catch {
      // Ignora: lo stato viene comunque riallineato dagli eventi.
    }
  }
  if (mode === 'window') {
    try {
      await window.iptv?.setWindowFullscreen?.(false)
    } catch {
      // Ignora.
    }
  }
}

/** Vero quando l'elemento passato è quello attualmente in fullscreen. */
export function isElementFullscreen(element: HTMLElement | null): boolean {
  return Boolean(element && document.fullscreenElement === element)
}
