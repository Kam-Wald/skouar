import { useCallback, useEffect, useRef, useState } from 'react'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { useDismiss } from '../../shared/useDismiss'
import { snapshotBeforeImport } from '../../shared/backup'
import { dayKey, focusByDay, spawnRecurring, WIP_LIMIT, wipExceeded } from './logic'
import {
  exportAll,
  importAll,
  listSessions,
  listTasks,
  parseCkExport,
  putTask,
  seedRoutines,
  uid,
  type CkSession,
  type CkTask
} from './store'

type ViewId = 'today' | 'kanban' | 'matrix' | 'review' | 'advice'

const VIEWS: { id: ViewId; label: string; icon: string; sub: string; emptyTitle: string; empty: string }[] = [
  {
    id: 'today',
    label: 'Aujourd’hui',
    icon: '⏱️',
    sub: 'Minuteurs, grenouille du jour 🐸 et rituels de la journée.',
    emptyTitle: 'Rien de lancé pour le moment',
    empty: 'Les minuteurs (Pomodoro, compte à rebours, chrono, respiration 4-7-8) et la checklist du jour arrivent dans la prochaine sous-partie.'
  },
  {
    id: 'kanban',
    label: 'Kanban',
    icon: '🗂️',
    sub: 'Trois colonnes, limite WIP 3, glisser-déposer des cartes.',
    emptyTitle: 'Aucune tâche',
    empty: 'Crée ta première tâche avec « Tâche rapide » (N) — le kanban complet (drag & drop, édition des cartes) arrive ensuite.'
  },
  {
    id: 'matrix',
    label: 'Matrice',
    icon: '🎯',
    sub: 'Urgent / important : quatre quadrants pour décider quoi faire.',
    emptyTitle: 'Matrice vide',
    empty: 'La matrice d’Eisenhower (4 quadrants, drag & drop entre eux) arrive dans une prochaine sous-partie.'
  },
  {
    id: 'review',
    label: 'Revue',
    icon: '📊',
    sub: 'Tes 7 derniers jours en chiffres : focus, énergie, tendance.',
    emptyTitle: 'Pas encore de données',
    empty: 'Lance un minuteur et reviens ici : barres de focus, énergie moyenne, Pareto et tendance de semaine.'
  },
  {
    id: 'advice',
    label: 'Conseils',
    icon: '💡',
    sub: 'Jusqu’à 5 conseils calculés sur tes propres données.',
    emptyTitle: 'Pas encore de conseil',
    empty: 'Les conseils se calculent sur tes sessions et tes tâches — utilise Cockpit un peu et reviens ici.'
  }
]

const SHORTCUTS: { keys: string; label: string; soon?: boolean }[] = [
  { keys: 'N', label: 'tâche rapide' },
  { keys: 'Espace', label: 'démarrer / arrêter le minuteur', soon: true },
  { keys: 'Ctrl K', label: 'palette de commandes', soon: true },
  { keys: 'Échap', label: 'fermer les popovers' }
]

export default function CockpitApp(): JSX.Element {
  const [view, setView] = useState<ViewId>('today')
  const [loading, setLoading] = useState(true)
  const [sessions, setSessions] = useState<CkSession[]>([])
  const [tasks, setTasks] = useState<CkTask[]>([])
  const [showQuick, setShowQuick] = useState(false)
  const [quickTitle, setQuickTitle] = useState('')
  const [showHelp, setShowHelp] = useState(false)
  const [toast, setToast] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useDismiss('ck-quick', showQuick, () => setShowQuick(false))
  useDismiss('ck-help', showHelp, () => setShowHelp(false))

  const reload = useCallback(async () => {
    const [s, ta] = await Promise.all([listSessions(), listTasks(), seedRoutines()])
    const spawned = spawnRecurring(ta, Date.now(), uid)
    for (const sp of spawned) await putTask(sp)
    setSessions(s)
    setTasks(spawned.length ? [...ta, ...spawned].sort((a, b) => a.createdAt - b.createdAt) : ta)
    setLoading(false)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent<string>).detail ?? '')
    window.addEventListener('skouar:toast', on)
    return () => window.removeEventListener('skouar:toast', on)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      const tag = el?.tagName ?? ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
      e.preventDefault()
      setShowQuick(true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const downloadBlob = (blob: Blob, filename: string): void => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      notify('Téléchargement indisponible dans cet environnement')
      return
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const exportData = useCallback(async (filename?: string): Promise<void> => {
    const data = await exportAll()
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      filename ?? `cockpit-sauvegarde-${dayKey(new Date())}.json`
    )
    if (!filename) notify('Données exportées 💾')
  }, [])

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const text =
        typeof f.text === 'function'
          ? await f.text()
          : await new Promise<string>((res, rej) => {
              const fr = new FileReader()
              fr.onload = () => res(String(fr.result))
              fr.onerror = () => rej(fr.error)
              fr.readAsText(f)
            })
      const data = parseCkExport(text)
      await snapshotBeforeImport()
      await exportData(`cockpit-sauvegarde-avant-import-${dayKey(new Date())}.json`)
      await importAll(data)
      await reload()
      notify('Données importées 📥 — un export de sécurité a été créé avant l’import')
    } catch (err) {
      notify(`Import impossible : ${(err as Error).message}`)
    }
  }

  const createQuick = useCallback(async () => {
    const title = quickTitle.trim()
    if (!title) return
    const t: CkTask = {
      id: uid(),
      title,
      col: 'todo',
      estMin: 30,
      urgent: false,
      important: false,
      color: '#64748b',
      value: 3,
      createdAt: Date.now(),
      doneAt: null,
      actualMin: 0,
      due: null,
      tags: [],
      goalId: null,
      recur: null
    }
    await putTask(t)
    setTasks((prev) => [...prev, t].sort((a, b) => a.createdAt - b.createdAt))
    setQuickTitle('')
    setShowQuick(false)
    notify('Tâche ajoutée ⚡')
  }, [quickTitle])

  const today = dayKey(new Date())
  const todayMin = focusByDay(sessions, [today])[0]?.min ?? 0
  const doing = tasks.filter((t) => t.col === 'doing').length
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0]

  const sidebar = (
    <div className="ck-side">
      <nav className="ck-nav" aria-label="Vues de Cockpit">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`ck-nav-item${view === v.id ? ' active' : ''}`}
            aria-label={`Vue ${v.label}`}
            aria-current={view === v.id ? 'page' : undefined}
            onClick={() => setView(v.id)}
          >
            <span className="ck-nav-icon" aria-hidden>
              {v.icon}
            </span>
            <span>{v.label}</span>
          </button>
        ))}
      </nav>
      <div className="ck-side-stats">
        <div>
          <span className="ck-side-stat-num">{Math.round(todayMin)}</span>
          <span className="ck-side-stat-label">min de focus aujourd’hui</span>
        </div>
        <div>
          <span className={`ck-side-stat-num${wipExceeded(doing) ? ' warn' : ''}`}>
            {doing}/{WIP_LIMIT}
          </span>
          <span className="ck-side-stat-label">tâches en cours</span>
        </div>
      </div>
      <div className="ck-side-actions">
        <button type="button" className="ck-btn primary" aria-label="Tâche rapide (N)" onClick={() => setShowQuick(true)}>
          ⚡ Tâche rapide <span className="ck-kbd">N</span>
        </button>
        <div className="ck-side-io">
          <button type="button" className="ck-btn" aria-label="Exporter les données (JSON)" onClick={() => void exportData()}>
            💾 Exporter
          </button>
          <button type="button" className="ck-btn" aria-label="Importer des données (JSON)" onClick={() => fileRef.current?.click()}>
            📥 Importer
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            aria-label="Fichier de sauvegarde JSON à importer"
            className="ck-file-hidden"
            onChange={(e) => void onImportFile(e)}
          />
        </div>
        <button type="button" className="ck-btn ghost" aria-label="Aide-mémoire des raccourcis" onClick={() => setShowHelp(true)}>
          ? Raccourcis
        </button>
      </div>
    </div>
  )

  if (loading) return <AppSkeleton />

  return (
    <AppShell
      appId="cockpit"
      appName="Cockpit"
      logo={`${import.meta.env.BASE_URL}app-icons/cockpit.svg`}
      sidebar={sidebar}
      mainClass="blocs-main ck-main"
    >
      <div className="ck-view">
        <header className="ck-view-head">
          <h1 className="ck-view-title">
            <span aria-hidden>{current.icon}</span> {current.label}
          </h1>
          <p className="ck-view-sub">{current.sub}</p>
        </header>
        <section className="ck-empty" aria-label={`Vue ${current.label}`}>
          <div className="ck-empty-icon" aria-hidden>
            {current.icon}
          </div>
          <p className="ck-empty-title">{current.emptyTitle}</p>
          <p className="ck-empty-text">{current.empty}</p>
        </section>
      </div>
      {showQuick && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop" data-pop="ck-quick" role="dialog" aria-label="Tâche rapide">
            <h3>
              ⚡ Tâche rapide <span className="ck-kbd">N</span>
            </h3>
            <input
              className="ck-input"
              aria-label="Titre de la tâche"
              autoFocus
              placeholder="Titre de la tâche…"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createQuick()
              }}
            />
            <div className="ck-pop-actions">
              <button type="button" className="ck-btn ghost" onClick={() => setShowQuick(false)}>
                Annuler
              </button>
              <button type="button" className="ck-btn primary" aria-label="Créer la tâche" disabled={!quickTitle.trim()} onClick={() => void createQuick()}>
                Créer
              </button>
            </div>
          </div>
        </div>
      )}
      {showHelp && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop" data-pop="ck-help" role="dialog" aria-label="Aide-mémoire des raccourcis">
            <h3>? Raccourcis</h3>
            <ul className="ck-shortcuts">
              {SHORTCUTS.map((s) => (
                <li key={s.keys}>
                  <span className="ck-kbd">{s.keys}</span>
                  <span>
                    {s.label}
                    {s.soon ? ' (prochaine sous-partie)' : ''}
                  </span>
                </li>
              ))}
            </ul>
            <div className="ck-pop-actions">
              <button type="button" className="ck-btn ghost" onClick={() => setShowHelp(false)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppShell>
  )
}
