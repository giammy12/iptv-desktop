import { useState, type FormEvent } from 'react'
import { LoaderCircle, LogIn, LogOut, ShieldCheck, UserPlus } from 'lucide-react'
import type { User } from '../types'

interface AuthScreenProps {
  onAuthenticated: (user: User) => void
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid_email: 'Inserisci un indirizzo email valido.',
  weak_password: 'La password deve avere almeno 8 caratteri.',
  email_in_use: 'Esiste già un account con questa email.',
  invalid_credentials: 'Email o password non corretti.',
  unauthorized: 'Sessione non valida: accedi di nuovo.',
  unknown: 'Operazione non riuscita. Riprova.',
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const switchMode = (next: 'login' | 'register') => {
    setMode(next)
    setError('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = mode === 'login'
        ? await window.iptv.authLogin({ email: email.trim(), password })
        : await window.iptv.authRegister({ email: email.trim(), password, name: name.trim() || undefined })
      if (!result.ok || !result.user) {
        setError(ERROR_MESSAGES[result.ok ? 'unknown' : result.error] || ERROR_MESSAGES.unknown)
        return
      }
      onAuthenticated(result.user)
    } catch {
      setError('Impossibile accedere. Riprova.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-shell">
        <aside className="auth-aside">
          <div className="auth-aside-brand">
            <span className="brand-mark"><LogIn size={24} /></span>
            <span><strong>IPTV Desktop</strong><small>Dirette e on demand</small></span>
          </div>
          <span className="eyebrow">TUTTO IL TUO INTRATTENIMENTO</span>
          <h1>La tua TV,<br />come la vuoi tu.</h1>
          <p>Canali live, film e serie in un’unica app. Account separati, preferiti e ripresa della visione su ogni schermo.</p>
          <div className="auth-features"><span>IPTV</span><span>TMDB</span><span>HLS</span><span>4K</span></div>
          <span className="auth-orbit" />
        </aside>

        <div className="auth-card">
          <header className="auth-brand">
            <span className="brand-mark"><LogIn size={22} /></span>
            <div>
              <strong>IPTV Desktop</strong>
              <small>Dirette e on demand, con il tuo account</small>
            </div>
          </header>

          <div className="segmented-control auth-tabs">
            <button type="button" className={mode === 'login' ? 'is-active' : ''} onClick={() => switchMode('login')}>
              <LogIn size={15} />Accedi
            </button>
            <button type="button" className={mode === 'register' ? 'is-active' : ''} onClick={() => switchMode('register')}>
              <UserPlus size={15} />Crea account
            </button>
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && (
              <label className="field">
                <span>Nome <em>facoltativo</em></span>
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Come vuoi essere chiamato" maxLength={80} autoComplete="name" />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nome@esempio.it"
                autoComplete="email"
                required
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'register' ? 'Almeno 8 caratteri' : 'La tua password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? 8 : undefined}
                required
              />
            </label>

            {error && <div className="form-error" role="alert">{error}</div>}

            <button type="submit" className="button button--primary auth-submit" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={17} /> : mode === 'login' ? <LogIn size={17} /> : <UserPlus size={17} />}
              {busy ? 'Attendi…' : mode === 'login' ? 'Accedi' : 'Crea il mio account'}
            </button>
          </form>

          <footer className="auth-footer">
            <ShieldCheck size={15} />
            <span>Account e dati restano in un database locale su questo dispositivo.</span>
          </footer>
        </div>
      </div>
    </div>
  )
}

interface LogoutButtonProps {
  user: User
  onLogout: () => void
}

export function UserBadge({ user, onLogout }: LogoutButtonProps) {
  const label = user.name || user.email.split('@')[0]
  return (
    <div className="sidebar-user">
      <span className="sidebar-avatar">{label.slice(0, 1).toUpperCase()}</span>
      <span className="sidebar-user-copy">
        <strong>{label}</strong>
        <small>{user.email}</small>
      </span>
      <button className="icon-button danger-hover" onClick={onLogout} title="Esci" aria-label="Esci dall’account">
        <LogOut size={15} />
      </button>
    </div>
  )
}
