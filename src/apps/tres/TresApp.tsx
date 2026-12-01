import { useCallback, useEffect, useState } from 'react'
import '../../styles/15-tres.css'
import AppShell from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { apps } from '../registry'
import { dispatchCmd, onCmd, type AppCommands } from '../../shared/cmdbar'
import { loadAppSettings, saveAppSettings, SETTINGS_EVENT } from '../../shared/Settings'
import { BOARD_TEMPLATES, newBoard, newDrawing, type Board } from './model'
import { DEFAULT_SETTINGS, deleteProject, kv, listProjects, loadDrawing, saveBoard, saveDrawing, saveProject, type ProjectRow, type TresSettings } from './store'
import SketchView from './SketchView'
import BoardView from './BoardView'

const app = apps.find((a) => a.id === 'tres')!

interface OpenState {
  projectId: string
  kind: 'sketch' | 'board'
  drawingId?: string
  boardId?: string
  name: string
}

export default function TresApp() {
  const [view, setView] = useState<'home' | 'sketch' | 'board'>('home')
  const [tplOpen, setTplOpen] = useState(false)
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
      setOpen({ projectId: pid, kind: 'sketch', drawingId: did, name: 'Croquis' })
      setView('sketch')
      void reload()
    } catch {
      notify('Création impossible (stockage indisponible)')
    }
  }

  const openProject = async (p: ProjectRow): Promise<void> => {
    if (p.kind === 'board') {
      setOpen({ projectId: p.id, kind: 'board', boardId: p.drawingIds[0], name: p.name })
      setView('board')
      return
    }
    if (!p.drawingIds[0]) return
    setOpen({ projectId: p.id, kind: 'sketch', drawingId: p.drawingIds[0], name: p.name })
    setView('sketch')
  }

  const newBoardProject = async (tplId: string): Promise<void> => {
    const now = Date.now()
    const pid = uid()
    const bid = uid()
    const tpl = BOARD_TEMPLATES.find((t) => t.id === tplId) ?? BOARD_TEMPLATES[0]
    let board: Board = tpl.make(bid)
    const p: ProjectRow = { id: pid, kind: 'board', name: board.name, drawingIds: [bid], createdAt: now, updatedAt: now }
    try {
      for (const it of board.items) {
        if (it.kind === 'frame' && !it.drawingId) {
          const did = uid()
          await saveDrawing(pid, newDrawing(did, it.name, uid()))
          board = { ...board, items: board.items.map((x) => (x.id === it.id ? { ...x, drawingId: did } : x)) }
        }
      }
      await saveProject(p)
      await saveBoard(pid, board)
      setTplOpen(false)
      setOpen({ projectId: pid, kind: 'board', boardId: bid, name: board.name })
      setView('board')
      void reload()
    } catch {
      notify('Création impossible (stockage indisponible)')
    }
  }

  const addBoardAroundSketch = async (): Promise<void> => {
    const o = open
    if (!o?.drawingId) return
    const d = await loadDrawing(o.drawingId)
    if (!d) return
    const bid = uid()
    const frame = { id: uid(), kind: 'frame' as const, x: 120, y: 100, w: Math.min(900, d.w), h: Math.min(640, d.h), rotation: 0, locked: false, groupId: null, drawingId: d.id, name: o.name }
    const board: Board = { ...newBoard(bid, `${o.name} — planche`), items: [frame] }
    const p = projects.find((x) => x.id === o.projectId)
    try {
      if (p) await saveProject({ ...p, kind: 'board', name: board.name, drawingIds: [bid], updatedAt: Date.now() })
      await saveBoard(o.projectId, board)
      setOpen({ projectId: o.projectId, kind: 'board', boardId: bid, name: board.name })
      setView('board')
      notify('Planche créée autour du croquis — le cadre garde ses traits et calques')
      void reload()
    } catch {
      notify('Conversion impossible (stockage indisponible)')
    }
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
            <button type="button" className="tres-cta" onClick={() => setTplOpen(!tplOpen)}>
            🗂️ Nouvelle planche
              <span>moodboard : déposer des références, composer</span>
            </button>
          </div>
          {tplOpen && (
            <div className="tres-tpl" role="dialog" aria-label="Modèle de planche">
              {BOARD_TEMPLATES.map((t) => (
                <button key={t.id} type="button" className="tres-cta tpl" onClick={() => void newBoardProject(t.id)}>
                  {t.name}
                </button>
              ))}
            </div>
          )}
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
      {view === 'sketch' && open?.drawingId && (
        <SketchView
          projectId={open.projectId}
          drawingId={open.drawingId}
          settings={settings ?? DEFAULT_SETTINGS}
          onSettings={onSettings}
          onAddBoardAround={() => void addBoardAroundSketch()}
          onRenamed={async (name) => {
            setOpen((o) => (o ? { ...o, name } : o))
            const p = projects.find((x) => x.id === open.projectId)
            if (p) await saveProject({ ...p, name, updatedAt: Date.now() })
            void reload()
          }}
        />
      )}
      {view === 'board' && open?.boardId && (
        <BoardView projectId={open.projectId} boardId={open.boardId} settings={settings ?? DEFAULT_SETTINGS} onSettings={onSettings} />
      )}
    </AppShell>
  )
}
