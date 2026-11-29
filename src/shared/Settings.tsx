import { useEffect, useRef, useState, type ReactNode } from 'react'
import { exportBackup, importBackup, snapshotBeforeImport } from './backup'
import { APP_DB_MAP, deleteDatabaseSafe } from './db'
import { notify } from './notify'
import { useDismiss } from './useDismiss'
import { applyTheme, getTheme, type ThemeChoice } from './ThemeButton'

export const SETTINGS_EVENT = 'skouar:settings'
const KEY = 'skouar:settings'

export type AppSettings = Record<string, unknown>

export function loadAllSettings(): { apps: Record<string, AppSettings> } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { apps: v.apps && typeof v.apps === 'object' ? v.apps : {} }
  } catch {
    return { apps: {} }
  }
}

export function loadAppSettings(appId: string): AppSettings {
  return loadAllSettings().apps[appId] ?? {}
}

export function saveAppSettings(appId: string, patch: AppSettings, broadcast = false): void {
  const all = loadAllSettings()
  all.apps[appId] = { ...all.apps[appId], ...patch }
  localStorage.setItem(KEY, JSON.stringify(all))
  if (broadcast) window.dispatchEvent(new CustomEvent(SETTINGS_EVENT))
}

export function broadcastSettings(): void {
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT))
}

interface Props {
  appId?: string
  appName?: string
  panel?: ReactNode
}

export default function SettingsButton({ appId, appName, panel }: Props) {
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState(getTheme())
  const [sideW, setSideW] = useState(() => {
    const v = Number(localStorage.getItem('skouar:sidebarW'))
    return Number.isFinite(v) && v >= 180 && v <= 440 ? v : 240
  })
  const [armed, setArmed] = useState(false)
  const [tab, setTab] = useState<'global' | 'app'>('global')
  const [armedBackup, setArmedBackup] = useState(false)
  const backupRef = useRef<HTMLInputElement>(null)

  useDismiss('settings', open, () => setOpen(false))

  useEffect(() => {
    if (!open) return
    setTheme(getTheme())
    setArmed(false)
    setTab('global')
    setArmedBackup(false)
  }, [open, appId])

  const choose = (t: ThemeChoice): void => {
    applyTheme(t)
    setTheme(t)
  }

  const wipeApp = async (): Promise<void> => {
    if (!appId) return
    if (!armed) {
      setArmed(true)
      return
    }
    localStorage.removeItem(KEY)
    const name = APP_DB_MAP[appId]
    if (name) {
      await deleteDatabaseSafe(name)
    }
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && k.startsWith(`skouar:${appId}`)) localStorage.removeItem(k)
    }
    location.reload()
  }

  const doExport = async (): Promise<void> => {
    try {
      const zip = await exportBackup()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(zip)
      a.download = `skouar-sauvegarde-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      notify('Sauvegarde exportée 📦')
    } catch {
      notify('Export impossible')
    }
  }

  const doImport = async (f: File): Promise<void> => {
    try {
      const how = await snapshotBeforeImport()
      notify(how === 'localStorage' ? 'Sauvegarde de sécurité enregistrée avant import' : 'Sauvegarde de sécurité téléchargée (ZIP) avant import')
      const r = await importBackup(f)
      notify(`Sauvegarde importée : ${r.ls} réglage(s), ${r.dbs} base(s) — rechargement…`)
      setTimeout(() => location.reload(), 900)
    } catch (e) {
      notify(`Import interrompu (${e instanceof Error ? e.message : 'ZIP illisible'}) — vos données actuelles sont intactes, une sauvegarde de sécurité a été faite avant`)
    }
  }

  return (
    <div className="settings-wrap" data-pop="settings">
      <button
        className="blocs-io"
        aria-label="Réglages"
        title="Réglages (généraux + de l'appli)"
        onClick={() => setOpen((o) => !o)}
      >
        ⚙️ Réglages
      </button>
      {open && (
        <div className="settings-modal" role="dialog" aria-label="Réglages">
          <div className="settings-head">
            <strong>⚙️ Réglages</strong>
            <button className="db-btn" aria-label="Fermer les réglages" onClick={() => setOpen(false)}>
              ✕
            </button>
          </div>
          <div className="settings-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'global'} className={`settings-tab-btn${tab === 'global' ? ' active' : ''}`} onClick={() => setTab('global')}>
              🌐 Général
            </button>
            {appId && (
              <button role="tab" aria-selected={tab === 'app'} className={`settings-tab-btn${tab === 'app' ? ' active' : ''}`} onClick={() => setTab('app')}>
                🧩 {appName ?? appId}
              </button>
            )}
          </div>
          <div className="settings-body">
            {tab === 'global' && (
            <section>
              <h3>🌐 Général — tout Skouar</h3>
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
              <label className="settings-field">
                <span>Largeur de la barre latérale par défaut (px)</span>
                <input
                  type="number"
                  min={180}
                  max={440}
                  value={sideW}
                  onChange={(e) => {
                    const v = Math.min(440, Math.max(180, Number(e.target.value) || 240))
                    setSideW(v)
                    localStorage.setItem('skouar:sidebarW', String(v))
                  }}
                />
              </label>
              <p className="settings-muted">
                Fond du launcher : choisis parmi les 17 presets (statiques + vidéos) directement sur la page d'accueil, en bas — un clic, c'est enregistré.
              </p>
              <div className="settings-sep" />
              <button className="db-btn" onClick={() => void doExport()}>
                💾 Exporter toutes mes données (ZIP)
              </button>
              <button
                className={`db-btn danger${armedBackup ? ' armed' : ''}`}
                onClick={() => {
                  if (!armedBackup) {
                    setArmedBackup(true)
                    return
                  }
                  backupRef.current?.click()
                }}
              >
                {armedBackup ? '⚠️ Confirmer l’import (remplace les données actuelles) ?' : '📥 Importer une sauvegarde (ZIP)'}
              </button>
              <input
                ref={backupRef}
                type="file"
                accept=".zip,application/zip"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  setArmedBackup(false)
                  if (f) void doImport(f)
                  e.target.value = ''
                }}
              />
              <button className="db-btn" onClick={() => location.reload()}>
                🔄 Recharger l'application
              </button>
            </section>
            )}
            {tab === 'app' && appId && (
              <section>
                <h3>🧩 {appName ?? appId}</h3>
                {panel ?? <p className="settings-muted">Les réglages de cette appli arrivent bientôt ici.</p>}
                <button className={`db-btn danger${armed ? ' armed' : ''}`} onClick={wipeApp}>
                  {armed ? `⚠️ Confirmer : effacer toutes les données de ${appName ?? appId} ?` : `🗑 Effacer les données de ${appName ?? appId}`}
                </button>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
