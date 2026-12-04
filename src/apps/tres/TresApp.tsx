import { useDismiss } from '../../shared/useDismiss'
import { useCallback, useEffect, useRef, useState } from 'react'
import '../../styles/15-tres.css'
import AppShell from '../../shared/AppShell'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { apps } from '../registry'
import { dispatchCmd, onCmd, type AppCommands } from '../../shared/cmdbar'
import { loadAppSettings, saveAppSettings, SETTINGS_EVENT } from '../../shared/Settings'
import { BOARD_TEMPLATES, newBoard, newDrawing, type Board } from './model'
import { DEFAULT_SETTINGS, deleteProject, kv, listDrawingsOf, listMediaOf, listPistesOf, listProjects, loadDrawing, saveBoard, saveDrawing, saveMedia, savePiste, saveProject, type ProjectRow, type TresSettings } from './store'
import { validateProjectPackage, remapPackage, PackageError } from './export'
import { acquireEditLock, type EditLock } from './tabLock'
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
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [tplOpen, setTplOpen] = useState(false)
  useDismiss('tres-templates', tplOpen, () => setTplOpen(false))
  const importRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<OpenState | null>(null)
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [settings, setSettings] = useState<TresSettings | null>(null)
  const [q, setQ] = useState('')
  const [searchScope, setSearchScope] = useState<'projects'>('projects')
  const [readOnly, setReadOnly] = useState(false)
  const lockRef = useRef<EditLock | null>(null)

  const lockGeneration = useRef(0)
  const releaseLock = useCallback(() => {
    lockGeneration.current++
    lockRef.current?.release()
    lockRef.current = null
  }, [])

  useEffect(() => releaseLock, [releaseLock])

  const takeLock = useCallback(async (projectId: string): Promise<boolean | undefined> => {
    releaseLock()
    const generation = lockGeneration.current
    const lock = await acquireEditLock(projectId)
    if (generation !== lockGeneration.current) {
      lock.release()
      return
    }
    if (lock.granted) lockRef.current = lock
    return lock.granted
  }, [releaseLock])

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
      const granted = await takeLock(pid)
      if (granted === undefined) return
      setReadOnly(!granted)
      setOpen({ projectId: pid, kind: 'sketch', drawingId: did, name: 'Croquis' })
      setView('sketch')
      void reload()
    } catch {
      notify('Création impossible (stockage indisponible)')
    }
  }

  const openProject = async (p: ProjectRow): Promise<void> => {
    if (!p.drawingIds[0]) {
      notify('Le projet ne contient plus de planche ou de croquis.')
      return
    }
    const granted = await takeLock(p.id)
    if (granted === undefined) return
    setReadOnly(!granted)
    if (!granted) notify('Projet déjà ouvert en édition dans un autre onglet — lecture seule ici')
    if (p.kind === 'board') {
      setOpen({ projectId: p.id, kind: 'board', boardId: p.drawingIds[0], name: p.name })
      setView('board')
      return
    }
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
      const granted = await takeLock(pid)
      if (granted === undefined) return
      setReadOnly(!granted)
      setOpen({ projectId: pid, kind: 'board', boardId: bid, name: board.name })
      setView('board')
      void reload()
    } catch {
      notify('Création impossible (stockage indisponible)')
    }
  }

  const importPackage = async (file: File): Promise<void> => {
    try {
      const pkg = await validateProjectPackage(file)
      const r = remapPackage(pkg)
      const now = Date.now()
      await saveProject({ id: r.projectId, kind: r.project.kind, name: `${r.project.name} (import)`, drawingIds: r.project.drawingIds, createdAt: now, updatedAt: now })
      for (const d of r.drawings) await saveDrawing(r.projectId, d)
      for (const m of r.media) await saveMedia(r.projectId, m)
      if (r.board) await saveBoard(r.projectId, r.board)
      for (const p of r.pistes) await savePiste(r.projectId, p)
      notify(`Projet « ${r.project.name} » importé en nouveau projet`)
      void reload()
    } catch (e) {
      notify(e instanceof PackageError ? `Paquet refusé : ${e.message}` : 'Import impossible — aucun projet créé')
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
      setReadOnly(false)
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
    contentExports: view !== 'home' && open
      ? open.kind === 'sketch'
        ? [
            { id: 'png', label: 'Exporter le croquis en PNG', run: () => dispatchCmd('tres', { type: 'export-png' }) },
            { id: 'svg', label: 'Exporter le croquis en SVG (vectoriel)', run: () => dispatchCmd('tres', { type: 'export-svg' }) },
            { id: 'tf', label: 'Envoyer vers Trameflash 🎬', run: () => dispatchCmd('tres', { type: 'export-to-trameflash' }) }
          ]
        : [
            { id: 'png', label: 'Exporter la planche en PNG', run: () => dispatchCmd('tres', { type: 'export-board-png' }) },
            { id: 'pdf', label: 'Exporter la planche en PDF (cadres ordonnés)', run: () => dispatchCmd('tres', { type: 'export-pdf' }) },
            { id: 'pkg', label: 'Exporter le projet éditable (.tres.zip)', run: () => dispatchCmd('tres', { type: 'export-package' }) }
          ]
      : [],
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

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'home', label: 'Accueil Tres', icon: '🏠', run: () => { releaseLock(); setView('home') } },
      { id: 'new-sketch', label: 'Nouveau croquis', icon: '✏️', keywords: 'créer dessiner', run: () => void newSketch() },
      ...BOARD_TEMPLATES.slice(0, 6).map((t) => ({ id: `tpl-${t.id}`, label: `Nouvelle planche — ${t.name}`, icon: '🖼', keywords: 'créer modèle', run: () => void newBoardProject(t.id) })),
      { id: 'import', label: 'Importer un projet (.tres.zip)', icon: '📥', keywords: 'ouvrir restaurer', run: () => importRef.current?.click() },
      ...projects.slice(0, 8).map((p) => ({ id: `proj-${p.id}`, label: `Ouvrir « ${p.name} »`, icon: p.kind === 'board' ? '🖼' : '✏️', run: () => void openProject(p) }))
    ]
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const e of commands.contentExports ?? []) cmds.push({ id: `exp-${e.id}`, label: e.label, icon: '⬇', run: e.run })
    return cmds
  })()

  const sidebar = (
    <>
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
    <AppShell appId="tres" appName="Tres" logo={app.logo!} commands={commands} sidebarStart={{ home: { onClick: () => { releaseLock(); setView('home') }, current: view === 'home' }, create: <button type="button" className="app-sidebar-link" onClick={() => void newSketch()}>Nouveau croquis</button> }} sidebar={sidebar}>
      {view === 'home' && (
        <section className="tres-home">
          <h2 className="tres-home-title">Dessiner, rassembler des idées.</h2>
          <div className="tres-home-actions">
            <button type="button" className="tres-cta primary" onClick={() => void newSketch()}>
              ✏️ Nouveau croquis
              <span>une feuille s’ouvre, crayon actif — premier trait en un clic</span>
            </button>
            <button type="button" className="tres-cta" data-pop="tres-templates" aria-expanded={tplOpen} onClick={() => setTplOpen(!tplOpen)}>
            🗂️ Nouvelle planche
              <span>moodboard : déposer des références, composer</span>
            </button>
          </div>
          {tplOpen && (
            <div className="tres-tpl" data-pop="tres-templates" role="dialog" aria-label="Modèle de planche">
              {BOARD_TEMPLATES.map((t) => (
                <button key={t.id} type="button" className="tres-cta tpl" onClick={() => void newBoardProject(t.id)}>
                  {t.name}
                </button>
              ))}
            </div>
          )}
          <div>
            <button type="button" className="tres-mini" onClick={() => importRef.current?.click()}>
              📥 Importer un projet (.tres.zip)
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".zip,application/zip"
              className="tres-hidden"
              aria-label="Importer un projet Tres"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importPackage(f)
                e.target.value = ''
              }}
            />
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
      {view === 'sketch' && open?.drawingId && (
        <SketchView
          projectId={open.projectId}
          drawingId={open.drawingId}
          readOnly={readOnly}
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
        <BoardView projectId={open.projectId} boardId={open.boardId} readOnly={readOnly} settings={settings ?? DEFAULT_SETTINGS} onSettings={onSettings} />
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Tres" />}
    </AppShell>
  )
}
