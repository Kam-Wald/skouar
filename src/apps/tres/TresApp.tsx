import { useCallback, useEffect, useState } from 'react'
import '../../styles/15-tres.css'
import AppShell from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { apps } from '../registry'
import { dispatchCmd, onCmd, type AppCommands } from '../../shared/cmdbar'
import { loadAppSettings, saveAppSettings, SETTINGS_EVENT } from '../../shared/Settings'
import { newDrawing } from './model'
import { DEFAULT_SETTINGS, deleteProject, kv, listProjects, saveDrawing, saveProject, type ProjectRow, type TresSettings } from './store'
import SketchView from './SketchView'

const app = apps.find((a) => a.id === 'tres')!

interface OpenState {
  projectId: string
  drawingId: string
  name: string
}

export default function TresApp() {
  const [view, setView] = useState<'home' | 'sketch'>('home')
  const [open, setOpen] = useState<OpenState | null>(null)
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [settings, setSettings] = useState<TresSettings | null>(null)
  const [q, setQ] = useState('')
  const [searchScope, setSearchScope] = useState<'projects'>('projects')

  const reload = useCallback(async (): Promise<void> => {
    try {
      setProjects(await listProjects())
    } catch {
      notify('Lecture des projets impossible — liste vide en mémoire, rien n’est écrit')
    }
  }, [])

  useEffect(() => {
    let alive = true
    const s = loadAppSettings('tres') as Partial<TresSettings>
    kv.loadKV<Partial<TresSettings>>('settings')
      .then((v) => alive && setSettings({ ...DEFAULT_SETTINGS, ...s, ...(v ?? {}) }))
      .catch(() => alive && setSettings({ ...DEFAULT_SETTINGS, ...s }))
    void reload()
    return () => {
      alive = false
    }
  }, [reload])

  useEffect(() => {
    const on = () => setSettings((prev) => ({ ...(prev ?? DEFAULT_SETTINGS), ...(loadAppSettings('tres') as Partial<TresSettings>) }))
    window.addEventListener(SETTINGS_EVENT, on)
    return () => window.removeEventListener(SETTINGS_EVENT, on)
  }, [])

  useEffect(() => {
    return onCmd<{ type: 'search'; q: string }>('tres', (d) => {
      if (d.type === 'search') setQ(d.q)
    })
  }, [])

  const onSettings = (patch: Partial<TresSettings>): void => {
    setSettings((prev) => {
      const next = { ...(prev ?? DEFAULT_SETTINGS), ...patch }
      void kv.saveKV('settings', next).catch(() => {})
      saveAppSettings('tres', patch, true)
      return next
    })
  }

  const newSketch = async (): Promise<void> => {
    const now = Date.now()
    const pid = uid()
    const did = uid()
    const lid = uid()
    const d = newDrawing(did, 'Croquis', lid)
    const p: ProjectRow = { id: pid, kind: 'sketch', name: 'Croquis', drawingIds: [did], createdAt: now, updatedAt: now }
    try {
      await saveProject(p)
      await saveDrawing(pid, d)
      await kv.saveKV('settings', { ...(settings ?? DEFAULT_SETTINGS), lastProjectId: pid })
      setOpen({ projectId: pid, drawingId: did, name: 'Croquis' })
      setView('sketch')
      void reload()
    } catch {
      notify('Création impossible (stockage indisponible)')
    }
  }

  const openProject = async (p: ProjectRow): Promise<void> => {
    if (p.kind !== 'sketch' || !p.drawingIds[0]) {
      notify('Les planches arrivent avec le lot TR2')
      return
    }
    setOpen({ projectId: p.id, drawingId: p.drawingIds[0], name: p.name })
    setView('sketch')
  }

  const removeProject = async (p: ProjectRow): Promise<void> => {
    try {
      await deleteProject(p.id)
      notify(`« ${p.name} » supprimé`)
      void reload()
    } catch {
      notify('Suppression impossible')
    }
  }

  const qLower = q.trim().toLowerCase()
  const visible = qLower ? projects.filter((p) => p.name.toLowerCase().includes(qLower)) : projects

  const commands: AppCommands = {
    search: [{ id: 'projects', label: 'Dans les projets Tres', placeholder: 'Nom de projet…', run: (s) => dispatchCmd('tres', { type: 'search', q: s }) }],
    exports: open
      ? [{ id: 'png', label: 'Exporter le croquis en PNG', run: () => dispatchCmd('tres', { type: 'export-png' }) }]
      : [{ id: 'none', label: 'Aucun rendu à exporter pour l’instant', run: () => notify('Ouvre un croquis pour exporter') }],
    backups: [],
    help: [
      {
        title: 'Croquis',
        items: [
          { keys: 'Crayon + glisser', label: 'tracer un trait (pression du stylet prise en compte)' },
          { keys: 'Sélection + glisser', label: 'déplacer la sélection' },
          { keys: 'Lasso', label: 'sélectionner plusieurs objets' },
          { keys: 'Ctrl+Z / Ctrl+Maj+Z', label: 'annuler / rétablir' },
          { keys: 'Suppr', label: 'supprimer la sélection' },
          { keys: 'Molette', label: 'zoom autour du pointeur' },
          { keys: 'Espace + glisser', label: 'déplacer le canevas' },
          { keys: 'Échap', label: 'fermer l’interface active' }
        ]
      }
    ]
  }

  const sidebar = (
    <>
      <p className="tres-side-label">Tres</p>
      <button type="button" className="tres-side-btn" onClick={() => setView('home')}>
        Accueil
      </button>
      <button type="button" className="tres-side-btn primary" onClick={() => void newSketch()}>
        + Nouveau croquis
      </button>
      <p className="tres-side-label">Projets récents</p>
      {projects.slice(0, 8).map((p) => (
        <button key={p.id} type="button" className="tres-side-btn" onClick={() => void openProject(p)}>
          {p.name}
        </button>
      ))}
      {projects.length === 0 && <p className="tres-side-hint">Aucun projet pour l’instant.</p>}
    </>
  )

  return (
    <AppShell appId="tres" appName="Tres" logo={app.logo!} commands={commands} sidebar={sidebar}>
      {view === 'home' && (
        <section className="tres-home">
          <h2 className="tres-home-title">Dessiner, rassembler des idées.</h2>
          <div className="tres-home-actions">
            <button type="button" className="tres-cta primary" onClick={() => void newSketch()}>
              ✏️ Nouveau croquis
              <span>une feuille s’ouvre, crayon actif — premier trait en un clic</span>
            </button>
            <button type="button" className="tres-cta" onClick={() => notify('Les planches d’inspiration arrivent avec le lot TR2')}>
            🗂️ Nouvelle planche
              <span>moodboard — lot TR2</span>
            </button>
          </div>
          <h3 className="tres-home-sub">Projets récents</h3>
          {!visible.length && <p className="tres-empty">{projects.length ? 'Aucun projet ne correspond à la recherche.' : 'Aucun projet pour l’instant — clique sur « Nouveau croquis ».'}</p>}
          <ul className="tres-list">
            {visible.map((p) => (
              <li key={p.id} className="tres-row">
                <button type="button" className="tres-row-main" onClick={() => void openProject(p)}>
                  <strong>{p.name}</strong>
                  <span>{p.kind === 'sketch' ? 'Croquis' : 'Planche'} · {new Date(p.updatedAt).toLocaleString('fr-FR')}</span>
                </button>
                <button type="button" className="tres-row-del" aria-label={`Supprimer ${p.name}`} onClick={() => void removeProject(p)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view === 'sketch' && open && (
        <SketchView
          projectId={open.projectId}
          drawingId={open.drawingId}
          settings={settings ?? DEFAULT_SETTINGS}
          onSettings={onSettings}
          onRenamed={async (name) => {
            setOpen((o) => (o ? { ...o, name } : o))
            const p = projects.find((x) => x.id === open.projectId)
            if (p) await saveProject({ ...p, name, updatedAt: Date.now() })
            void reload()
          }}
        />
      )}
    </AppShell>
  )
}
