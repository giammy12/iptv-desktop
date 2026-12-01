import { Capacitor } from '@capacitor/core'
import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles.css'
import App from './App'

async function bootstrap() {
  if (!window.iptv && Capacitor.isNativePlatform()) {
    const { installNativeBridge } = await import('./lib/native-bridge')
    await installNativeBridge()
  }
  if (Capacitor.getPlatform() === 'android') {
    document.documentElement.classList.add('android-tv')
  }
  if (Capacitor.isNativePlatform() || new URLSearchParams(window.location.search).has('tv')) {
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
