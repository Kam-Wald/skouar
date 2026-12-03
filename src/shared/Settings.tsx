import { Settings as SettingsIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, lazy, Suspense, type ReactNode, type RefObject } from 'react'
import { exportBackup, listSnapshots, planRestore, planRestoreSnapshot, executeRestore, snapshotBeforeImport, SNAPSHOT_PREFIX, type RestorePlan, type SnapshotInfo } from './backup'
import { APP_DB_MAP, deleteDatabaseSafe } from './db'
import { notify } from './notify'
import { useDismiss } from './useDismiss'
import { applyTheme, getTheme, type ThemeChoice } from './ThemeButton'
import { stampLastBackup } from './diagnostic/model'
import { apps } from '../apps/registry'

const DiagnosticPanel = lazy(() => import('./diagnostic/DiagnosticPanel'))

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
  iconOnly?: boolean
  appId?: string
  appName?: string
  panel?: ReactNode
}

interface DialogProps extends Props {
  docked?: boolean
  onClose: () => void
  triggerRef?: RefObject<HTMLButtonElement>
}

export function SettingsDialog({ appId, appName, panel, docked = false, onClose, triggerRef: extTriggerRef }: DialogProps) {
  const localTriggerRef = useRef<HTMLButtonElement>(null)
  const triggerRef = extTriggerRef ?? localTriggerRef
  const [theme, setTheme] = useState(getTheme())
  const [sideW, setSideW] = useState(() => {
    const v = Number(localStorage.getItem('skouar:sidebarW'))
    return Number.isFinite(v) && v >= 180 && v <= 440 ? v : 240
  })
  const [armed, setArmed] = useState(false)
  const [tab, setTab] = useState<'global' | 'app' | 'diagnostic'>('global')
  const [armedBackup, setArmedBackup] = useState(false)
  const backupRef = useRef<HTMLInputElement>(null)
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([])
  const [preview, setPreview] = useState<{ plan: RestorePlan; source: string; snapshotKey?: string; file?: File } | null>(null)
  const [busy, setBusy] = useState(false)
  const [downloadConfirm, setDownloadConfirm] = useState(false)
  const dlRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)

  const closeSettings = useCallback((): void => {
    setPreview(null)
    setDownloadConfirm(false)
    const el = prevFocusRef.current
    prevFocusRef.current = null
    if (el && el !== document.body && document.contains(el)) el.focus()
    else triggerRef.current?.focus()
    onClose()
  }, [onClose])

  useDismiss('settings', true, closeSettings)

  useEffect(() => {
    setTheme(getTheme())
    setArmed(false)
    setTab('global')
    setArmedBackup(false)
    setPreview(null)
    setSnapshots(listSnapshots())
  }, [appId])

  useEffect(() => {
    prevFocusRef.current = (document.activeElement as HTMLElement | null) ?? null
    const firstTab = wrapRef.current?.querySelector('.settings-tab-btn') as HTMLElement | null
    ;(firstTab ?? panelRef.current)?.focus()
  }, [])

  useEffect(() => {
    if (preview) previewRef.current?.focus()
  }, [preview])

  useEffect(() => {
    if (downloadConfirm) dlRef.current?.focus()
  }, [downloadConfirm])

  const onWrapKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape' && preview) {
      e.stopPropagation()
      setPreview(null)
      setDownloadConfirm(false)
      panelRef.current?.focus()
      return
    }
    if (e.key !== 'Tab' || !wrapRef.current) return
    const focusables = Array.from(
      wrapRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
    ).filter((el) => !el.hasAttribute('disabled') && (el.getAttribute('type') ?? '') !== 'hidden')
    if (!focusables.length) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement as HTMLElement | null
    if (e.shiftKey && (active === first || !active || !wrapRef.current.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || !active || !wrapRef.current.contains(active))) {
      e.preventDefault()
      first.focus()
    }
  }

  const onTabsKeyDown = (e: React.KeyboardEvent): void => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
    const tabs = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])
    if (!tabs.length) return
    e.preventDefault()
    const idx = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true')
    let next = idx < 0 ? 0 : idx
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else next = tabs.length - 1
    const t = tabs[next]
    t.focus()
    t.click()
  }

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
    const name = APP_DB_MAP[appId]
    const clearAppKeys = (): void => {
      const all = loadAllSettings()
      if (all.apps[appId]) {
        delete all.apps[appId]
        localStorage.setItem(KEY, JSON.stringify(all))
      }
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i)
        if (k && k.startsWith(`skouar:${appId}`)) localStorage.removeItem(k)
      }
    }
    if (!name) {
      clearAppKeys()
      location.reload()
      return
    }
    const h = deleteDatabaseSafe(name)
    const st = await h.promise
    if (st === 'deleted') {
      clearAppKeys()
      notify(`Données de ${appName ?? appId} effacées 🗑`)
      setTimeout(() => location.reload(), 600)
    } else if (st === 'failed') {
      notify(`Échec de la suppression de « ${name} » — réglages conservés`)
      setArmed(false)
    } else {
      notify(`Suppression toujours en attente${h.wasBlocked() ? ' — un autre onglet bloque l’opération' : ''}…`)
      h.onSettled((s2) => {
        if (s2 === 'deleted') {
          clearAppKeys()
          notify(`Suppression terminée — données de ${appName ?? appId} effacées 🗑`)
          setTimeout(() => location.reload(), 600)
        } else {
          notify('Suppression échouée — réglages conservés')
        }
      })
    }
  }

  const openPreviewZip = async (f: File): Promise<void> => {
    try {
      const plan = await planRestore(f)
      setPreview({ plan, source: f.name, file: f })
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Archive illisible')
    }
  }

  const openPreviewSnapshot = async (key: string): Promise<void> => {
    try {
      const plan = await planRestoreSnapshot(key)
      const ts = plan.manifest.createdAt || Number(key.slice(SNAPSHOT_PREFIX.length)) || Date.now()
      setPreview({ plan, source: `snapshot local du ${new Date(ts).toLocaleString('fr-FR')}`, snapshotKey: key })
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Snapshot illisible')
    }
  }

  const runRestore = async (how: 'localStorage' | 'download'): Promise<void> => {
    if (!preview) return
    setBusy(true)
    try {
      const replan = preview.snapshotKey ? await planRestoreSnapshot(preview.snapshotKey) : await planRestore(preview.file!)
      if (replan.signature !== preview.plan.signature) {
        setPreview({ ...preview, plan: replan })
        notify(`L’état local a changé depuis l’aperçu (copie de secours ${how === 'localStorage' ? 'enregistrée' : 'téléchargée'}) — vérifie l’aperçu et confirme à nouveau`)
        setBusy(false)
        return
      }
      const report = await executeRestore(replan)
      setSnapshots(listSnapshots())
      const sp = report.settings
      notify(
        `Restauration appliquée : +${sp.add.length} / ~${sp.modify.length} / −${sp.remove.length} réglage(s) (${sp.mode === 'replace' ? 'remplacer' : 'fusionner'}), ${report.dbs.length} base(s) — rechargement…`
      )
      setTimeout(() => location.reload(), 900)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Restauration interrompue — copie de secours disponible dans cette liste')
      setSnapshots(listSnapshots())
      setBusy(false)
    }
  }

  const confirmRestore = async (): Promise<void> => {
    if (!preview || busy) return
    setBusy(true)
    let how: 'localStorage' | 'download'
    try {
      how = await snapshotBeforeImport()
    } catch {
      notify('Copie de secours impossible — restauration annulée, aucune donnée modifiée')
      setBusy(false)
      setPreview(null)
      return
    }
    if (how === 'download') {
      setDownloadConfirm(true)
      setBusy(false)
      return
    }
    await runRestore(how)
  }

  const continueAfterDownload = async (): Promise<void> => {
    setDownloadConfirm(false)
    await runRestore('download')
  }

  const cancelAfterDownload = (): void => {
    setDownloadConfirm(false)
    setBusy(false)
    setPreview(null)
    notify('Restauration annulée — aucune donnée modifiée ; le ZIP téléchargé reste réimportable via « Importer une sauvegarde »')
  }

  const doExport = async (): Promise<void> => {
    try {
      const zip = await exportBackup()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(zip)
      a.download = `skouar-sauvegarde-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      stampLastBackup()
      notify('Sauvegarde exportée 📦')
    } catch {
      notify('Export impossible')
    }
  }

  const doImport = async (f: File): Promise<void> => {
    await openPreviewZip(f)
  }

  return (
    <div className="settings-wrap" data-pop="settings" ref={wrapRef} onKeyDown={onWrapKeyDown}>
      <div className={`settings-modal${docked ? ' settings-docked' : ''}`} role="dialog" aria-modal="true" aria-label="Réglages" ref={panelRef} tabIndex={-1}>
          <div className="settings-head">
            <strong>⚙️ Réglages</strong>
            <button className="db-btn" aria-label="Fermer les réglages" onClick={closeSettings}>
              ✕
            </button>
          </div>
          <div className="settings-tabs" role="tablist" aria-label="Onglets des réglages" onKeyDown={onTabsKeyDown}>
            <button
              role="tab"
              id="settings-tab-global"
              aria-controls="settings-panel-global"
              aria-selected={tab === 'global'}
              className={`settings-tab-btn${tab === 'global' ? ' active' : ''}`}
              onClick={() => setTab('global')}
            >
              🌐 Général
            </button>
            {appId && (
              <button
                role="tab"
                id="settings-tab-app"
                aria-controls="settings-panel-app"
                aria-selected={tab === 'app'}
                className={`settings-tab-btn${tab === 'app' ? ' active' : ''}`}
                onClick={() => setTab('app')}
              >
                🧩 {appName ?? appId}
              </button>
            )}
            <button
              role="tab"
              id="settings-tab-diagnostic"
              aria-controls="settings-panel-diagnostic"
              aria-selected={tab === 'diagnostic'}
              className={`settings-tab-btn${tab === 'diagnostic' ? ' active' : ''}`}
              onClick={() => setTab('diagnostic')}
            >
              🔎 Diagnostic
            </button>
          </div>
          <div className="settings-body">
            {tab === 'global' && (
            <section role="tabpanel" id="settings-panel-global" aria-labelledby="settings-tab-global" tabIndex={0}>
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
              <div className="settings-sep" />
              <h3>🛟 Sauvegardes et restauration</h3>
              {snapshots.length === 0 && (
                <p className="settings-muted">Aucune sauvegarde de sécurité locale pour l'instant — une copie est créée automatiquement avant chaque import.</p>
              )}
              {snapshots.map((sn) => (
                <div key={sn.key} className="settings-row">
                  <span>
                    {new Date(sn.ts).toLocaleString('fr-FR')} — {Math.max(1, Math.round(sn.sizeChars / 1024))} Ko{sn.kind === 'legacy' ? ' (ancien format, fusion)' : ''}
                  </span>
                  <button type="button" className="db-btn" aria-label={`Aperçu du snapshot du ${new Date(sn.ts).toLocaleString('fr-FR')}`} onClick={() => void openPreviewSnapshot(sn.key)}>
                    Aperçu
                  </button>
                </div>
              ))}
              <p className="settings-muted">
                Les grosses sauvegardes de secours sont téléchargées en ZIP : réimporte-les via « Importer une sauvegarde (ZIP) » ci-dessus. Lors d’une restauration avec ZIP téléchargé, une confirmation te demande de vérifier que le fichier est conservé avant toute modification.
              </p>
            </section>
            )}
            {tab === 'app' && appId && (
              <section role="tabpanel" id="settings-panel-app" aria-labelledby="settings-tab-app" tabIndex={0}>
                <h3>🧩 {appName ?? appId}</h3>
                {panel ?? <p className="settings-muted">Les réglages de cette appli arrivent bientôt ici.</p>}
                <button className={`db-btn danger${armed ? ' armed' : ''}`} onClick={wipeApp}>
                  {armed ? `⚠️ Confirmer : effacer toutes les données de ${appName ?? appId} ?` : `🗑 Effacer les données de ${appName ?? appId}`}
                </button>
              </section>
            )}
            {tab === 'diagnostic' && (
              <section role="tabpanel" id="settings-panel-diagnostic" aria-labelledby="settings-tab-diagnostic" tabIndex={0}>
                <Suspense fallback={<p className="settings-muted">Chargement du diagnostic…</p>}>
                  <DiagnosticPanel />
                </Suspense>
              </section>
            )}
          </div>
        </div>
      {preview && (
        <div className="settings-modal" role="dialog" aria-modal="true" aria-label={`Aperçu avant restauration — ${preview.source}`} ref={previewRef} tabIndex={-1}>
          <div className="settings-head">
            <strong>Aperçu avant restauration — {preview.source}</strong>
            <button className="db-btn" aria-label="Annuler la restauration" onClick={() => setPreview(null)}>
              ✕
            </button>
          </div>
          <div className="settings-body">
            <p className="settings-muted">Validation effectuée, aucune donnée modifiée pour l'instant. Une copie de secours de l'état actuel sera créée à la confirmation.</p>
            <p>
              <b>Réglages :</b> mode <b>{preview.plan.settings.mode === 'replace' ? 'remplacer' : 'fusionner'}</b> — +{preview.plan.settings.add.length} ajouté(s), ~{preview.plan.settings.modify.length} modifié(s), −{preview.plan.settings.remove.length} supprimé(s)
              {preview.plan.settings.mode === 'merge' && ' (archive ancienne : les clés absentes sont conservées)'}
            </p>
            <p>
              <b>Bases ({preview.plan.dbs.length}) :</b>
            </p>
            <ul>
              {preview.plan.dbs.map((d) => (
                <li key={d.name}>
                  {d.appId ? apps.find((a) => a.id === d.appId)?.name ?? d.appId : d.name} ({d.name}) — {d.records} enregistrement(s), {d.stores} table(s), schéma v{d.version}
                </li>
              ))}
            </ul>
            {preview.plan.warnings.map((w) => (
              <p key={w} className="settings-muted">
                ⚠️ {w}
              </p>
            ))}
            <div className="settings-row">
              <button type="button" className="db-btn danger" aria-label="Confirmer la restauration" disabled={busy} onClick={() => void confirmRestore()}>
                Confirmer la restauration
              </button>
              <button type="button" className="db-btn" aria-label="Annuler la restauration (aucune modification)" onClick={() => setPreview(null)}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
      {downloadConfirm && preview && (
        <div className="settings-modal" role="dialog" aria-modal="true" aria-label="Confirmer la conservation du ZIP de secours" ref={dlRef} tabIndex={-1}>
          <div className="settings-head">
            <strong>📥 ZIP de secours téléchargé</strong>
          </div>
          <div className="settings-body">
            <p>
              La copie de secours de l’état actuel dépasse la limite de stockage local : un fichier <code>skouar-avant-import-*.zip</code> vient d’être téléchargé.
            </p>
            <p>
              Le navigateur ne confirme pas que ce fichier est bien conservé. <b>Confirme que tu l’as enregistré</b> — il se réimporte via « Importer une sauvegarde (ZIP) » — ou annule : <b>aucune donnée ne sera modifiée</b>.
            </p>
            <div className="settings-row">
              <button type="button" className="db-btn danger" aria-label="Confirmer que le ZIP de secours est conservé, puis continuer la restauration" disabled={busy} onClick={() => void continueAfterDownload()}>
                J’ai conservé le ZIP — continuer la restauration
              </button>
              <button type="button" className="db-btn" aria-label="Annuler la restauration, données intactes" onClick={cancelAfterDownload}>
                Annuler (données intactes)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function SettingsButton({ appId, appName, panel, iconOnly = false }: Props) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={triggerRef}
        data-pop="settings"
        className="blocs-io"
        aria-label="Réglages"
        title="Réglages (généraux + de l'appli)"
        onClick={() => setOpen((o) => !o)}
      >
        <SettingsIcon size={18} aria-hidden />{!iconOnly && <span>Réglages</span>}
      </button>
      {open && <SettingsDialog appId={appId} appName={appName} panel={panel} onClose={() => setOpen(false)} triggerRef={triggerRef} />}
    </>
  )
}
