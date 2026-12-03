import { Capacitor } from '@capacitor/core'
import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles.css'
import App from './App'

async function bootstrap() {
  const params = new URLSearchParams(window.location.search)
  const forceTv = params.has('tv')

  // Bridge dati: nativo (Capacitor) oppure web (anteprima/PWA). In Electron il
  // preload installa già window.iptv, quindi nessuno dei due viene sovrascritto.
  if (!window.iptv) {
    if (Capacitor.isNativePlatform()) {
      const { installNativeBridge } = await import('./lib/native-bridge')
      await installNativeBridge()
    } else {
      const { installWebBridge } = await import('./lib/web-bridge')
      installWebBridge()
    }
  }

  const tvMode = Capacitor.getPlatform() === 'android' || forceTv
  if (tvMode) {
    document.documentElement.classList.add('android-tv')
    // Attiva subito la navigazione col telecomando, già dalla schermata di login.
    const { installTvNavigation } = await import('./tv/navigation')
    installTvNavigation()
  }

  // La vecchia navigazione geometrica resta solo per eventuali client nativi non-TV.
  if (!tvMode && Capacitor.isNativePlatform()) {
    const { installTvMode } = await import('./lib/tv')
    installTvMode()
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}

void bootstrap()
