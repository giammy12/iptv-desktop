import { useEffect, useState } from 'react'
import { Clapperboard, Database, HardDrive, KeyRound, Keyboard, RotateCcw, ShieldCheck } from 'lucide-react'
import type { AppData, SettingsInfo } from '../types'
import { Modal } from './Modal'

interface SettingsDialogProps {
  data: AppData
  onClose: () => void
  onReset: () => void
}

const KEY_SOURCE_LABEL: Record<string, string> = {
  env: 'variabile d’ambiente',
  settings: 'impostazioni locali',
  default: 'chiave predefinita del progetto',
}

export function SettingsDialog({ data, onClose, onReset }: SettingsDialogProps) {
  const [confirmReset, setConfirmReset] = useState(false)
  const [settings, setSettings] = useState<SettingsInfo | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    window.iptv.getSettings()
      .then((info) => {
        if (!active) return
        setSettings(info)
        setApiKey(info.tmdbApiKey || '')
      })
      .catch(() => { if (active) setSettings(null) })
    return () => { active = false }
  }, [])

  const saveKey = async () => {
    setSaving(true)
    setSaved(false)
    try {
      const info = await window.iptv.saveSettings({ tmdbApiKey: apiKey.trim() })
      setSettings(info)
      setApiKey(info.tmdbApiKey || '')
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2600)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Impostazioni" description="Gestisci i dati, il catalogo film/serie e scopri le scorciatoie dell’app." onClose={onClose}>
      <div className="settings-content">
        <div className="settings-stats">
          <div><span className="settings-stat-icon"><Database size={19} /></span><strong>{data.playlists.length}</strong><small>Playlist</small></div>
          <div><span className="settings-stat-icon"><HardDrive size={19} /></span><strong>{data.channels.length.toLocaleString('it-IT')}</strong><small>Canali salvati</small></div>
          <div><span className="settings-stat-icon"><ShieldCheck size={19} /></span><strong>Locale</strong><small>Archiviazione privata</small></div>
        </div>

        <section className="settings-section">
          <h3><Clapperboard size={17} />Catalogo film e serie</h3>
          <p className="settings-note">
            Le sezioni Film e Serie usano l’API di The Movie Database (TMDB) per catalogo, poster, trame e ricerca.
            La riproduzione usa il provider esterno vixsrc.to tramite l’<code>tmdb_id</code> del contenuto.
          </p>
          <label className="field">
            <span>Chiave API TMDB <em>(v3)</em></span>
            <div className="input-with-icon">
              <KeyRound size={16} />
              <input
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={settings?.tmdbConfigured ? 'Chiave configurata' : 'Incolla qui la chiave API'}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <small>
              {settings
                ? settings.tmdbConfigured
                  ? `Configurata · sorgente: ${KEY_SOURCE_LABEL[settings.tmdbKeySource || ''] || 'sconosciuta'}`
                  : 'Non configurata: film e serie resteranno disattivati.'
                : 'Verifica della chiave in corso…'}
            </small>
          </label>
          <div className="settings-actions">
            <button className="button button--primary" onClick={() => void saveKey()} disabled={saving}>
              {saved ? 'Chiave salvata' : saving ? 'Salvataggio…' : 'Salva chiave'}
            </button>
            <button className="button button--ghost" onClick={() => void window.iptv.openExternal('https://www.themoviedb.org/settings/api')}>
              Ottieni una chiave gratuita
            </button>
          </div>
        </section>

        <section className="settings-section">
          <h3><Keyboard size={17} />Scorciatoie</h3>
          <div className="shortcut-row"><span>Focus sulla ricerca</span><kbd>/</kbd></div>
          <div className="shortcut-row"><span>Canale precedente / successivo</span><span><kbd>Alt</kbd> + <kbd>←</kbd> / <kbd>→</kbd></span></div>
          <div className="shortcut-row"><span>Riproduzione / pausa</span><kbd>Spazio</kbd></div>
          <div className="shortcut-row"><span>Chiudi finestra o guida</span><kbd>Esc</kbd></div>
        </section>

        <section className="settings-section settings-danger">
          <div><h3>Ripristina l’app</h3><p>Elimina playlist, canali, preferiti, guide EPG, progressi di visione e preferiti film/serie dell’account.</p></div>
          {confirmReset ? (
            <div className="reset-confirm">
              <span>Sei sicuro? L’operazione non è reversibile.</span>
              <button className="button button--danger" onClick={() => { onReset(); onClose() }}>Sì, ripristina</button>
              <button className="button button--ghost" onClick={() => setConfirmReset(false)}>Annulla</button>
            </div>
          ) : (
            <button className="button button--danger-outline" onClick={() => setConfirmReset(true)}><RotateCcw size={16} />Ripristina dati</button>
          )}
        </section>
      </div>
    </Modal>
  )
}
