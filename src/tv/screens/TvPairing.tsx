import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Check, LoaderCircle, Smartphone, X } from 'lucide-react'

interface TvPairingProps {
  onAddPlaylistUrl: (url: string, name: string) => Promise<void> | void
  onClose: () => void
}

export function TvPairing({ onAddPlaylistUrl, onClose }: TvPairingProps) {
  const [status, setStatus] = useState<'starting' | 'ready' | 'received' | 'error'>('starting')
  const [qr, setQr] = useState('')
  const [pairUrl, setPairUrl] = useState('')
  const [error, setError] = useState('')
  const [receivedName, setReceivedName] = useState('')
  const handledRef = useRef(false)

  useEffect(() => {
    let disposed = false
    let removeListener: (() => void) | undefined

    const begin = async () => {
      if (!window.iptv.pairingStart || !window.iptv.onPairingSubmit) {
        setError('Funzione disponibile solo sull’app TV.')
        setStatus('error')
        return
      }
      const result = await window.iptv.pairingStart(8787)
      if (disposed) return
      if (!result.ok) { setError(result.error); setStatus('error'); return }
      setPairUrl(result.url)
      try {
        const dataUrl = await QRCode.toDataURL(result.url, { width: 360, margin: 1, color: { dark: '#0a0a0e', light: '#ffffff' } })
        if (!disposed) setQr(dataUrl)
      } catch { /* QR non generato: mostriamo comunque l'URL */ }
      if (!disposed) setStatus('ready')

      removeListener = window.iptv.onPairingSubmit!((data) => {
        if (handledRef.current || !data.url) return
        handledRef.current = true
        setReceivedName(data.name || data.url)
        setStatus('received')
        void Promise.resolve(onAddPlaylistUrl(data.url, data.name))
        window.setTimeout(() => { if (!disposed) onClose() }, 1800)
      })
    }

    void begin()
    return () => {
      disposed = true
      if (removeListener) removeListener()
      void window.iptv.pairingStop?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="tv-pairing" data-focus-overlay data-focus-page>
      <div className="tv-pairing-card">
        <button type="button" className="tv-pairing-close" data-focusable data-focus-initial onClick={onClose} aria-label="Chiudi">
          <X size={20} />
        </button>

        <div className="tv-pairing-head">
          <span className="tv-pairing-icon"><Smartphone size={24} /></span>
          <div>
            <h2>Aggiungi una playlist dal telefono</h2>
            <p>Comodo per non digitare link lunghi col telecomando.</p>
          </div>
        </div>

        {status === 'starting' && (
          <div className="tv-pairing-body"><LoaderCircle className="spin" size={34} /><span>Avvio del collegamento…</span></div>
        )}

        {status === 'error' && (
          <div className="tv-pairing-body tv-pairing-err"><strong>Non disponibile</strong><p>{error}</p></div>
        )}

        {status === 'ready' && (
          <div className="tv-pairing-body">
            {qr ? <img className="tv-pairing-qr" src={qr} alt="QR" /> : null}
            <ol className="tv-pairing-steps">
              <li>Col telefono <b>sulla stessa rete Wi-Fi</b> della TV, inquadra il QR.</li>
              <li>Si apre una pagina: <b>incolla il link M3U</b> e premi invia.</li>
              <li>La playlist comparirà qui nelle Dirette.</li>
            </ol>
            <div className="tv-pairing-url">oppure apri: <b>{pairUrl}</b></div>
          </div>
        )}

        {status === 'received' && (
          <div className="tv-pairing-body tv-pairing-ok">
            <span className="tv-pairing-tick"><Check size={30} /></span>
            <strong>Playlist ricevuta</strong>
            <p>{receivedName}</p>
            <span>Caricamento dei canali…</span>
          </div>
        )}
      </div>
    </div>
  )
}
