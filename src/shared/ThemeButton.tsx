import { SunMoon } from 'lucide-react'
import { useState } from 'react'
import { useDismiss } from './useDismiss'

export type ThemeChoice = 'system' | 'dark' | 'light'

export function getTheme(): ThemeChoice {
  const v = localStorage.getItem('skouar:theme')
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

export function resolveTheme(choice: ThemeChoice): 'dark' | 'light' {
  if (choice === 'system') {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return choice
}

export function applyTheme(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = resolveTheme(choice)
  localStorage.setItem('skouar:theme', choice)
  // l'ancienne préférence de couleur d'accent globale n'existe plus : chaque appli a sa couleur d'identité
  localStorage.removeItem('skouar:accent')
  window.dispatchEvent(new CustomEvent('skouar:settings'))
}

export default function ThemeButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const [theme, setTheme] = useState<ThemeChoice>(getTheme())
  const [open, setOpen] = useState(false)
  useDismiss('theme', open, () => setOpen(false))

  const choose = (t: ThemeChoice) => {
    applyTheme(t)
    setTheme(t)
  }

  return (
    <div className="theme-wrap" data-pop="theme">
      <button type="button" className="blocs-io" aria-label="Thème" aria-expanded={open} title="Thème clair / sombre / système" onClick={() => setOpen((o) => !o)}>
        <SunMoon size={18} aria-hidden />{!iconOnly && <span>Thème</span>}
      </button>
      {open && (
        <div className="theme-pop">
          <div className="theme-row">
            <button className={`db-btn${theme === 'system' ? ' active' : ''}`} onClick={() => choose('system')}>
              🖥️ Système
            </button>
            <button className={`db-btn${theme === 'light' ? ' active' : ''}`} onClick={() => choose('light')}>
              ☀️ Clair
            </button>
            <button className={`db-btn${theme === 'dark' ? ' active' : ''}`} onClick={() => choose('dark')}>
              🌙 Sombre
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
