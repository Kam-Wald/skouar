import { useEffect, useRef, useState } from 'react'
import '../../styles/08-kod.css'
import AppShell from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { apps } from '../registry'
import Sidebar from './Sidebar'
import Editor from './Editor'
import TabsBar from './TabsBar'
import { buildTree, canMove, makeNode, nameError, trashIds, type TreeNode } from './tree'
import { BIG_FILE_BYTES, fileToDataURL, fileToText, isImageName, safeFileName } from './lib'
import { IMPORT_MAX_BYTES, planImports, dedupeName } from './importFiles'
import { addTab, closeOthers, closeRight, closeTab, moveTab, reopenTab, toggleBookmark, togglePin } from './tabs'
import { ConflictDialog, FindBar, ProjectFind, QuickOpen, SnippetsPanel, TemplatesPanel, type QuickItem } from './Overlays'
import { CommandPalette } from '../../shared/CommandPalette'
import { useDismiss } from '../../shared/useDismiss'
import { snapshotBeforeImport } from '../../shared/backup'
import { exportProjectZip, importZipPlan, filesToNodes, buildZipEntries } from './zipio'
import { mergeSnippets, parseSnippets, serializeSnippets, type KodSnippet } from './snippets'
import { expandTemplate, type KodTemplate } from './templates'
import { DEFAULT_KEYMAP, kmOf } from './keymap'
import { useOverlayKeys, type KodOverlay } from './useOverlayKeys'
import type { AppCommands } from '../../shared/cmdbar'
import SettingsPanel from './SettingsPanel'
import { previewKindOf, renderMd, renderPreview } from './preview'
import { projectStats } from './stats'
import { StatsPanel } from './Overlays'
import DiskPanel from './DiskPanel'
import { diskBaseName, flattenDisk, planExternal, readHandleText, scanDir, writeHandle, type DirHandleLike, type DiskEntry, type FileHandleLike } from './disk'
import { applyRepl, replaceIn, symbolIndex, type FindOpts, type Match } from './search'
import { pathOf } from './tree'
import { langOf } from './highlight'
import { HL_THEMES } from './themes'
import { staticIssues, syntaxIssues, type KodIssue } from './diagnostics'
import { buildIndex, findDef, importSpecAtOffset, resolveImport, type DefFile } from './definitions'
import { DiffView, GitPanel, HistoryPanel, RestoreConfirm } from './GitPanels'
import { fmtDate, gitDirtySet, planRestore, type GitFile, type RestoreChange } from './history'
import {
  deleteBranch,
  getBranch,
  listBranches,
  listCommits,
  listVersions,
  pushVersion,
  saveCommit,
  saveBranch,
  setBranch,
  type KodBranch,
  type KodCommit,
  type KodVersion
} from './store'
import {
  db,
  deleteProjectCascade,
  ensureDefaultProject,
  getUi,
  kv,
  listNodes,
  listProjects,
  saveNode,
  saveProject,
  saveUi,
  type KodNode,
  type KodProject,
  type UiState
} from './store'

const app = apps.find((a) => a.id === 'kod')!

export default function KodApp() {
  const [projects, setProjects] = useState<KodProject[]>([])
  const [nodes, setNodes] = useState<KodNode[]>([])
  const [ui, setUi] = useState<UiState | null>(null)
  const [toast, setToast] = useState('')
  const [bufs, setBufs] = useState<Record<string, { content: string; dirty: boolean; real?: FileHandleLike }>>({})
  const [goto, setGoto] = useState<{ nodeId: string; line: number; nonce: number } | null>(null)
  const [overlay, setOverlay] = useState<null | KodOverlay>(null)
  const [synIssues, setSynIssues] = useState<KodIssue[]>([])
  const [versions, setVersions] = useState<KodVersion[]>([])
  const [commits, setCommits] = useState<KodCommit[]>([])
  const [branches, setBranches] = useState<KodBranch[]>([])
  const [branch, setBranchState] = useState('main')
  const [diffView, setDiffView] = useState<{ title: string; a: string; b: string } | null>(null)
  const [restorePlan, setRestorePlan] = useState<{ commit: KodCommit; plan: RestoreChange[] } | null>(null)
  const [snips, setSnips] = useState<KodSnippet[]>([])
  const [keys, setKeys] = useState<Record<string, string>>({ ...DEFAULT_KEYMAP })
  const [pendingSel, setPendingSel] = useState<{ start: number; end: number; nonce: number } | null>(null)
  const [external, setExternal] = useState<{ content: string; nonce: number } | null>(null)
  const [cmd, setCmd] = useState<{ id: string; nonce: number; body?: string } | null>(null)
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null)
  const [diskTree, setDiskTree] = useState<DiskEntry[]>([])
  const [loose, setLoose] = useState<Record<string, { name: string; handle: FileHandleLike }>>({})
  const [extChanged, setExtChanged] = useState<string[]>([])
  const [conflict, setConflict] = useState<{ key: string; name: string; diskContent: string } | null>(null)
  const mtimesRef = useRef<Record<string, number>>({})
  const diskTreeRef = useRef<DiskEntry[]>([])
  const looseRef = useRef<Record<string, { name: string; handle: FileHandleLike }>>({})
  const bufsRef = useRef(bufs)
  const conflictQueueRef = useRef<{ key: string; name: string; diskContent: string }[]>([])
  const conflictRef = useRef<{ key: string; name: string; diskContent: string } | null>(null)

  const projectId = ui?.projectId ?? projects[0]?.id ?? null
  const diskFiles = flattenDisk(diskTree)
  const diskHandleOf = (key: string): FileHandleLike | undefined => diskFiles.find((f) => f.key === key)?.handle ?? loose[key]?.handle
  const diskNameOf = (key: string): string => {
    const f = diskFiles.find((x) => x.key === key)
    return f ? diskBaseName(f.path) : loose[key]?.name ?? key
  }
  const diskPseudoNode = (key: string): KodNode => ({
    id: key,
    parentId: null,
    projectId: projectId ?? '',
    name: diskNameOf(key),
    kind: 'file',
    content: bufs[key]?.content ?? '',
    updatedAt: 0
  })
  const openTabs = ui ? ui.openTabs.filter((t) => nodes.some((n) => n.id === t && !n.deleted) || (t.startsWith('real:') && (bufs[t] !== undefined || diskFiles.some((f) => f.key === t)))) : []
  const activeTabOk = ui?.activeTab && (nodes.some((n) => n.id === ui.activeTab && !n.deleted) || (ui.activeTab.startsWith('real:') && (bufs[ui.activeTab] !== undefined || diskFiles.some((f) => f.key === ui.activeTab))))
  const activeId = activeTabOk ? ui!.activeTab! : openTabs[openTabs.length - 1] ?? null
  const activeNode = activeId ? (activeId.startsWith('real:') ? diskPseudoNode(activeId) : nodes.find((n) => n.id === activeId && !n.deleted)) : undefined
  const activeContent = (): string =>
    activeId ? bufs[activeId]?.content ?? nodes.find((n) => n.id === activeId)?.content ?? '' : ''
  const contentOf = (id: string): string => bufs[id]?.content ?? nodes.find((n) => n.id === id)?.content ?? ''
  const activeIdRef = useRef<string | null>(null)
  activeIdRef.current = activeId
  bufsRef.current = bufs
  looseRef.current = loose
  diskTreeRef.current = diskTree
  conflictRef.current = conflict

  const reload = async (): Promise<void> => {
    let ps = await listProjects()
    if (!ps.length) ps = [await ensureDefaultProject()]
    const u0 = await getUi()
    const cleanOpen = u0.openTabs.filter((t) => !t.startsWith('real:'))
    const cleanClosed = u0.closedTabs.filter((t) => !t.startsWith('real:'))
    let cleanActive = u0.activeTab
    if (cleanActive?.startsWith('real:')) cleanActive = cleanOpen[cleanOpen.length - 1] ?? null
    if (cleanOpen.length !== u0.openTabs.length || cleanClosed.length !== u0.closedTabs.length || cleanActive !== u0.activeTab) {
      u0.openTabs = cleanOpen
      u0.closedTabs = cleanClosed
      u0.activeTab = cleanActive
      await saveUi(u0)
    }
    const pid = u0.projectId && ps.some((p) => p.id === u0.projectId) ? u0.projectId : ps[0].id
    const ns = await listNodes(pid, true)
    setProjects(ps)
    setNodes(ns)
    setUi({ ...u0, projectId: pid })
    const br = await getBranch(pid)
    await setBranch(pid, br)
    setBranchState(br)
    setBranches(await listBranches(pid))
    setCommits(await listCommits(pid, br))
    setSnips(((await kv.loadKV('snippets')) as KodSnippet[] | undefined) ?? [])
    setKeys(kmOf((await kv.loadKV('keymap')) as Record<string, string> | undefined))
  }

  useEffect(() => {
    if (!activeId) {
      setVersions([])
      return
    }
    void listVersions(activeId).then(setVersions)
  }, [activeId])

  useEffect(() => {
    void reload().catch(() => notify('Lecture impossible — état vide en mémoire, rien n’est écrit'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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

  const patchUi = async (patch: Partial<UiState>): Promise<void> => {
    if (!ui) return
    const next = { ...ui, ...patch }
    setUi(next)
    await saveUi(next)
  }

  const onSelectProject = async (id: string): Promise<void> => {
    await patchUi({ projectId: id })
    setNodes(await listNodes(id, true))
  }

  const onAddProject = (name: string): string | null => {
    const n = safeFileName(name)
    if (!name.trim()) return 'Nom requis'
    if (projects.some((p) => p.name.toLowerCase() === n.toLowerCase())) return 'Ce projet existe déjà'
    void (async () => {
      const p: KodProject = { id: uid(), name: n, createdAt: Date.now() }
      await saveProject(p)
      await reload()
      await patchUi({ projectId: p.id })
      setNodes(await listNodes(p.id, true))
      notify(`Projet « ${n} » créé`)
    })()
    return null
  }

  const onRenameProject = (id: string, name: string): string | null => {
    const n = safeFileName(name)
    if (!name.trim()) return 'Nom requis'
    if (projects.some((p) => p.id !== id && p.name.toLowerCase() === n.toLowerCase())) return 'Ce projet existe déjà'
    void (async () => {
      const p = projects.find((x) => x.id === id)
      if (p) await saveProject({ ...p, name: n })
      await reload()
      notify('Projet renommé')
    })()
    return null
  }

  const onDeleteProject = (id: string): void => {
    void (async () => {
      const name = projects.find((p) => p.id === id)?.name ?? ''
      await deleteProjectCascade(id)
      await reload()
      notify(`Projet « ${name} » supprimé (fichiers et commits emportés)`)
    })()
  }

  const onToggleExpand = (id: string): void => {
    if (!ui) return
    const expanded = ui.expanded.includes(id) ? ui.expanded.filter((x) => x !== id) : [...ui.expanded, id]
    void patchUi({ expanded })
  }

  const [newFileName, setNewFileName] = useState<string | null>(null)
  const [newFileError, setNewFileError] = useState('')
  useDismiss('kod-new-file', newFileName !== null, () => setNewFileName(null))

  const onCreateNode = (parentId: string | null, kind: 'file' | 'dir', name: string, open = false): string | null => {
    if (!projectId) return 'Aucun projet'
    const err = nameError(nodes, parentId, name)
    if (err) return err
    void (async () => {
      const n = makeNode(projectId, parentId, kind, name)
      await saveNode(n)
      if (parentId && !ui?.expanded.includes(parentId)) await patchUi({ expanded: [...(ui?.expanded ?? []), parentId] })
      await reload()
      if (open && kind === 'file') onOpenFile(n.id)
      notify(`${kind === 'dir' ? 'Dossier' : 'Fichier'} « ${n.name} » créé`)
    })().catch(() => notify('Impossible de créer cet élément.'))
    return null
  }

  const onRenameNode = (id: string, name: string): string | null => {
    const n = nodes.find((x) => x.id === id)
    if (!n) return 'Introuvable'
    const err = nameError(nodes, n.parentId ?? null, name, id)
    if (err) return err
    void (async () => {
      await saveNode({ ...n, name: safeFileName(name) })
      await reload()
      notify('Renommé')
    })()
    return null
  }

  const onTrashNode = (id: string): void => {
    void (async () => {
      const ids = trashIds(nodes, id)
      const all = await db.table<KodNode, string>('nodes').toArray()
      await db.table<KodNode, string>('nodes').bulkPut(all.filter((n) => ids.includes(n.id)).map((n) => ({ ...n, deleted: true })))
      await reload()
      notify('Envoyé dans la corbeille (restaurable)')
    })()
  }

  const onRestoreNode = (id: string): void => {
    void (async () => {
      const ids = trashIds(nodes, id)
      const all = await db.table<KodNode, string>('nodes').toArray()
      await db.table<KodNode, string>('nodes').bulkPut(all.filter((n) => ids.includes(n.id)).map((n) => ({ ...n, deleted: false })))
      await reload()
      notify('Restauré depuis la corbeille')
    })()
  }

  const onPurgeTrash = (): void => {
    void (async () => {
      const ids = trashIds2(nodes)
      if (ids.length) await db.table<KodNode, string>('nodes').bulkDelete(ids)
      await reload()
      notify('Corbeille vidée (suppression définitive)')
    })()
  }

  const onMoveNode = (id: string, targetDirId: string | null): void => {
    if (!canMove(nodes, id, targetDirId)) {
      notify('Déplacement impossible (dossier dans lui-même ?)')
      return
    }
    void (async () => {
      const n = nodes.find((x) => x.id === id)
      if (!n) return
      await saveNode({ ...n, parentId: targetDirId })
      await reload()
      notify('Déplacé')
    })()
  }

  const ensureBuf = (id: string): void => {
    setBufs((prev) => {
      if (prev[id] || id.startsWith('real:')) return prev
      return { ...prev, [id]: { content: nodes.find((x) => x.id === id)?.content ?? '', dirty: false } }
    })
  }

  const onOpenFile = (id: string): void => {
    if (!ui) return
    ensureBuf(id)
    void patchUi({ openTabs: addTab(ui.openTabs, id), activeTab: id })
  }

  const onCloseTab = (id: string): void => {
    if (!ui) return
    const r = closeTab(ui.openTabs, ui.activeTab, ui.closedTabs, id)
    void patchUi({ openTabs: r.openTabs, activeTab: r.activeTab, closedTabs: r.closedTabs })
  }

  const onReopenTab = (): void => {
    if (!ui) return
    const r = reopenTab(ui.openTabs, ui.activeTab, ui.closedTabs)
    if (r.activeTab) ensureBuf(r.activeTab)
    void patchUi({ openTabs: r.openTabs, activeTab: r.activeTab, closedTabs: r.closedTabs })
  }

  const onPinTab = (id: string): void => {
    if (!ui) return
    void patchUi({ pinned: togglePin(ui.pinned, id) })
  }

  const onMoveTab = (id: string, targetId: string | null): void => {
    if (!ui) return
    void patchUi({ openTabs: moveTab(ui.openTabs, id, targetId) })
  }

  const onCloseOthers = (id: string): void => {
    if (!ui) return
    void patchUi({ openTabs: closeOthers(ui.openTabs, id), activeTab: ui.activeTab && ui.openTabs.includes(ui.activeTab) ? ui.activeTab : id })
  }

  const onCloseRight = (id: string): void => {
    if (!ui) return
    const next = closeRight(ui.openTabs, id)
    void patchUi({ openTabs: next, activeTab: ui.activeTab && next.includes(ui.activeTab) ? ui.activeTab : id })
  }

  const onNewFile = (ext: string): void => {
    if (!projectId) return
    const taken = new Set(nodes.filter((n) => !n.deleted && (n.parentId ?? null) === null).map((n) => n.name.toLowerCase()))
    const name = dedupeName(taken, `nouveau${ext}`)
    void (async () => {
      const n = makeNode(projectId, null, 'file', name)
      await saveNode(n)
      await reload()
      ensureBuf(n.id)
      if (ui) await patchUi({ openTabs: addTab(ui.openTabs, n.id), activeTab: n.id })
      notify(`Fichier « ${name} » créé`)
    })()
  }

  const onEditBuf = (nodeId: string, content: string): void => {
    setBufs((prev) => ({ ...prev, [nodeId]: { ...prev[nodeId], content, dirty: true } }))
  }

  const onOpenDiskDir = async (): Promise<void> => {
    if (!window.showDirectoryPicker) {
      notify('Ouvrir un dossier réel non supporté par ce navigateur — projet local uniquement')
      return
    }
    try {
      const h = await window.showDirectoryPicker({ id: 'skouar-kod', mode: 'readwrite' })
      const req = h as unknown as { requestPermission?: (o: { mode: string }) => Promise<string> }
      if (req.requestPermission) {
        try {
          await req.requestPermission({ mode: 'readwrite' })
        } catch {
          /* permission refusée : lecture seule possible */
        }
      }
      const t = await scanDir(h as unknown as DirHandleLike, '')
      setDiskTree(t)
      const mt: Record<string, number> = {}
      for (const e of flattenDisk(t)) if (e.mtime) mt[e.key] = e.mtime
      mtimesRef.current = mt
      setExtChanged([])
      setDirHandle(h)
      notify(`Dossier « ${h.name} » ouvert`)
    } catch {
      /* annulé */
    }
  }

  const onOpenDiskFiles = async (): Promise<void> => {
    if (!window.showOpenFilePicker) {
      notify('Ouvrir un fichier non supporté par ce navigateur')
      return
    }
    try {
      const hs = await window.showOpenFilePicker({ multiple: true })
      let opened = 0
      for (const h of hs) {
        const f = await h.getFile()
        if (f.size > IMPORT_MAX_BYTES) {
          notify(`« ${h.name} » trop gros (max 8 Mo) — ignoré`)
          continue
        }
        const key = `real:file:${h.name}:${uid()}`
        const text = isImageName(h.name) ? await fileToDataURL(f) : await fileToText(f)
        setLoose((prev) => ({ ...prev, [key]: { name: h.name, handle: h as unknown as FileHandleLike } }))
        mtimesRef.current[key] = f.lastModified
        setBufs((prev) => ({ ...prev, [key]: { content: text, dirty: false, real: h as unknown as FileHandleLike } }))
        if (ui) await patchUi({ openTabs: addTab(ui.openTabs, key), activeTab: key })
        opened++
      }
      if (opened) notify(`${opened} fichier(s) ouvert(s)`)
    } catch {
      /* annulé */
    }
  }

  const onOpenDiskFile = async (key: string): Promise<void> => {
    const handle = diskHandleOf(key)
    if (!handle || !ui) return
    try {
      const text = await readHandleText(handle, diskNameOf(key))
      mtimesRef.current[key] = (await handle.getFile()).lastModified
      setBufs((prev) => ({ ...prev, [key]: { content: text, dirty: false, real: handle } }))
      void patchUi({ openTabs: addTab(ui.openTabs, key), activeTab: key })
    } catch {
      notify(`Lecture de « ${diskNameOf(key)} » impossible`)
    }
  }

  const onRescanDisk = async (): Promise<void> => {
    if (!dirHandle) return
    const t = await scanDir(dirHandle as unknown as DirHandleLike, '')
    setDiskTree(t)
    const mt: Record<string, number> = {}
    for (const e of flattenDisk(t)) if (e.mtime) mt[e.key] = e.mtime
    mtimesRef.current = mt
    setExtChanged([])
    notify('Dossier actualisé ⟳')
  }

  const onReloadExternal = async (): Promise<void> => {
    let n = 0
    let skipped = 0
    for (const key of extChanged) {
      const handle = diskHandleOf(key)
      if (!handle) continue
      const b = bufsRef.current[key]
      if (b?.dirty) {
        skipped++
        continue
      }
      try {
        const f = await handle.getFile()
        mtimesRef.current[key] = f.lastModified
        const text = isImageName(diskNameOf(key)) ? await fileToDataURL(f) : await fileToText(f)
        setBufs((prev) => (prev[key] ? { ...prev, [key]: { ...prev[key], content: text, dirty: false } } : prev))
        if (key === activeIdRef.current) setExternal({ content: text, nonce: Date.now() })
        n++
      } catch {
        /* ignoré */
      }
    }
    setExtChanged([])
    if (n) notify(`${n} fichier(s) rechargé(s) depuis le disque ⟳`)
    if (skipped) notify(`${skipped} fichier(s) non rechargé(s) : modifiés localement en même temps`)
  }

  const pumpConflict = (): void => {
    setConflict(conflictQueueRef.current.shift() ?? null)
  }

  const pollExternal = async (): Promise<void> => {
    const entries: { key: string; name: string; handle: FileHandleLike }[] = [
      ...flattenDisk(diskTreeRef.current).map((e) => ({ key: e.key, name: e.name, handle: e.handle! })),
      ...Object.entries(looseRef.current).map(([key, v]) => ({ key, name: v.name, handle: v.handle }))
    ]
    const changed: string[] = []
    const mt: Record<string, number> = { ...mtimesRef.current }
    for (const e of entries) {
      try {
        const m = (await e.handle.getFile()).lastModified
        mt[e.key] = m
        const prev = mtimesRef.current[e.key]
        if (prev !== undefined && m !== prev && !changed.includes(e.key) && !conflictQueueRef.current.some((c) => c.key === e.key) && conflictRef.current?.key !== e.key) changed.push(e.key)
      } catch {
        /* ignoré */
      }
    }
    mtimesRef.current = mt
    if (!changed.length) return
    const nextExt = new Set(extChanged)
    for (const key of changed) {
      const handle = diskHandleOf(key)
      if (!handle) continue
      const b = bufsRef.current[key]
      if (!b) {
        nextExt.add(key)
        continue
      }
      const plan = planExternal(b.dirty, true)
      try {
        const diskContent = await readHandleText(handle, diskNameOf(key))
        if (plan === 'reload') {
          setBufs((prev) => (prev[key] ? { ...prev, [key]: { ...prev[key], content: diskContent, dirty: false } } : prev))
          if (key === activeIdRef.current) setExternal({ content: diskContent, nonce: Date.now() })
        } else {
          conflictQueueRef.current.push({ key, name: diskNameOf(key), diskContent })
        }
        nextExt.add(key)
      } catch {
        /* ignoré */
      }
    }
    setExtChanged([...nextExt])
    if (conflictQueueRef.current.length && !conflictRef.current) pumpConflict()
  }

  const resolveConflict = (action: 'keep' | 'take' | 'compare'): void => {
    const c = conflictRef.current
    if (!c) return
    if (action === 'take') {
      setBufs((prev) => (prev[c.key] ? { ...prev, [c.key]: { ...prev[c.key], content: c.diskContent, dirty: false } } : prev))
      if (c.key === activeIdRef.current) setExternal({ content: c.diskContent, nonce: Date.now() })
      notify(`« ${c.name} » rechargé depuis le disque`)
    } else if (action === 'compare') {
      setDiffView({ title: `${c.name} — disque → local`, a: c.diskContent, b: bufsRef.current[c.key]?.content ?? '' })
      notify('Comparaison ouverte — la version locale est conservée')
    } else {
      notify('Version locale conservée')
    }
    setExtChanged((prev) => prev.filter((k) => k !== c.key))
    conflictRef.current = null
    setConflict(null)
    if (conflictQueueRef.current.length) pumpConflict()
  }

  const onSaveAs = async (): Promise<void> => {
    if (!activeId?.startsWith('real:') || !bufs[activeId] || !window.showSaveFilePicker) return
    try {
      const h = await window.showSaveFilePicker({ suggestedName: activeNode?.name || 'nouveau.txt' })
      await writeHandle(h as unknown as FileHandleLike, bufs[activeId].content)
      setBufs((prev) => ({ ...prev, [activeId]: { ...prev[activeId], dirty: false, real: h as unknown as FileHandleLike } }))
      mtimesRef.current[activeId] = Date.now()
      notify('Enregistré sous… 💾')
    } catch {
      /* annulé */
    }
  }

  const onToggleBookmark = (nodeId: string, line: number): void => {
    if (!ui) return
    void patchUi({ bookmarks: toggleBookmark(ui.bookmarks, nodeId, line) })
  }

  const onGoBookmark = (nodeId: string, line: number): void => {
    onOpenFile(nodeId)
    setGoto({ nodeId, line, nonce: Date.now() })
  }

  useOverlayKeys(keys, setOverlay, onReopenTab)

  useEffect(() => {
    if (!dirHandle && Object.keys(loose).length === 0) return
    void pollExternal()
    const iv = setInterval(() => void pollExternal(), 4000)
    const onFocus = (): void => void pollExternal()
    const onPoll = (): void => void pollExternal()
    window.addEventListener('focus', onFocus)
    window.addEventListener('kod:poll', onPoll)
    return () => {
      clearInterval(iv)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('kod:poll', onPoll)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirHandle, diskTree, loose])

  const onSaveNode = async (nodeId: string, rawContent: string): Promise<void> => {
    if (nodeId.startsWith('real:')) {
      const handle = bufs[nodeId]?.real ?? diskHandleOf(nodeId)
      if (!handle) return
      const content = ui?.cleanTrailing ? rawContent.replace(/[ \t]+$/gm, '') : rawContent
      try {
        await writeHandle(handle, content)
        mtimesRef.current[nodeId] = Date.now()
        setBufs((prev) => (prev[nodeId] ? { ...prev, [nodeId]: { ...prev[nodeId], content, dirty: false } } : prev))
        if (content !== rawContent) setExternal({ content, nonce: Date.now() })
        notify('Enregistré sur le disque 💾')
      } catch {
        notify('Écriture impossible (permission refusée ?)')
      }
      return
    }
    const n = nodes.find((x) => x.id === nodeId)
    if (!n) return
    const content = ui?.cleanTrailing ? rawContent.replace(/[ \t]+$/gm, '') : rawContent
    const changed = n.content !== content
    await saveNode({ ...n, content })
    if (changed) {
      await pushVersion(nodeId, content)
      setVersions(await listVersions(nodeId))
    }
    setNodes((prev) => prev.map((x) => (x.id === nodeId ? { ...x, content } : x)))
    setBufs((prev) => (prev[nodeId] ? { ...prev, [nodeId]: { content, dirty: false } } : prev))
    if (content !== rawContent) setExternal({ content, nonce: Date.now() })
    notify(`« ${n.name} » enregistré`)
  }

  const pkind = activeNode ? previewKindOf(activeNode.name, activeContent()) : null

  const gitFiles: GitFile[] = nodes
    .filter((n) => n.kind === 'file')
    .map((n) => ({ id: n.id, name: pathOf(nodes, n.id), content: bufs[n.id]?.content ?? n.content, deleted: n.deleted }))

  const gitDirty = gitDirtySet(gitFiles, commits)

  const onShowHist = (): void => {
    if (activeId) void listVersions(activeId).then(setVersions)
    setOverlay({ kind: 'hist' })
  }

  const onShowGit = (): void => {
    setOverlay({ kind: 'git' })
  }

  const onRestoreVersion = async (v: KodVersion): Promise<void> => {
    if (!activeId) return
    const cur = activeContent()
    if (cur !== v.content) await pushVersion(activeId, cur, 'avant restauration')
    const n = nodes.find((x) => x.id === activeId)
    if (n) await saveNode({ ...n, content: v.content })
    setBufs((prev) => ({ ...prev, [activeId]: { content: v.content, dirty: false } }))
    setNodes((prev) => prev.map((x) => (x.id === activeId ? { ...x, content: v.content } : x)))
    setExternal({ content: v.content, nonce: Date.now() })
    setVersions(await listVersions(activeId))
    setOverlay(null)
    notify('Version restaurée — snapshot de l’état courant créé (garde-fou)')
  }

  const onCompareVersion = (v: KodVersion): void => {
    setDiffView({ title: `version du ${fmtDate(v.createdAt)} → actuel`, a: v.content, b: activeContent() })
  }

  const commitFilesOf = (onlyId?: string): Record<string, { name: string; content: string }> => {
    const out: Record<string, { name: string; content: string }> = {}
    for (const n of nodes.filter((x) => !x.deleted && x.kind === 'file' && (!onlyId || x.id === onlyId))) {
      out[n.id] = { name: pathOf(nodes, n.id), content: bufs[n.id]?.content ?? n.content }
    }
    return out
  }

  const onCommitProject = async (msg: string): Promise<void> => {
    if (!projectId) return
    const files = commitFilesOf()
    await saveCommit({ id: uid(), projectId, branch, message: msg.trim() || 'commit projet', files, createdAt: Date.now() })
    setCommits(await listCommits(projectId, branch))
    notify(`Commit projet (${Object.keys(files).length} fichiers) 🌿`)
  }

  const onCommitFile = async (msg: string): Promise<void> => {
    if (!projectId || !activeId) return
    const files = commitFilesOf(activeId)
    await saveCommit({ id: uid(), projectId, branch, message: msg.trim() || `commit ${nodes.find((n) => n.id === activeId)?.name ?? ''}`, files, createdAt: Date.now() })
    setCommits(await listCommits(projectId, branch))
    notify('Commit fichier 🌿')
  }

  const onNewBranch = async (name: string): Promise<void> => {
    if (!projectId) return
    await setBranch(projectId, name)
    setBranchState(name)
    setBranches(await listBranches(projectId))
    setCommits(await listCommits(projectId, name))
    notify(`Branche « ${name} » créée 🌿`)
  }

  const onSwitchBranch = async (name: string): Promise<void> => {
    if (!projectId) return
    await kv.saveKV(`branch:${projectId}`, name)
    setBranchState(name)
    setCommits(await listCommits(projectId, name))
  }

  const onDeleteBranch = async (id: string): Promise<void> => {
    if (!projectId) return
    const b = branches.find((x) => x.id === id)
    await deleteBranch(id)
    if (b && b.name === branch) {
      await kv.saveKV(`branch:${projectId}`, 'main')
      setBranchState('main')
      setCommits(await listCommits(projectId, 'main'))
    }
    setBranches(await listBranches(projectId))
    notify(`Branche « ${b?.name ?? ''} » supprimée`)
  }

  const onRestoreCommit = (c: KodCommit): void => {
    setRestorePlan({ commit: c, plan: planRestore(c, gitFiles) })
  }

  const onConfirmRestore = async (): Promise<void> => {
    if (!restorePlan || !projectId) return
    const { commit, plan } = restorePlan
    for (const ch of plan) {
      if (ch.kind === 'ajouté') continue
      const n = nodes.find((x) => x.id === ch.id)
      if (!n) continue
      const cur = bufs[n.id]?.content ?? n.content
      const ref = commit.files[n.id]?.content ?? ''
      if (cur !== ref) await pushVersion(n.id, cur, `avant restauration du commit ${commit.id.slice(0, 6)}`)
    }
    for (const [id, c] of Object.entries(commit.files)) {
      const n = nodes.find((x) => x.id === id)
      if (!n) continue
      await saveNode({ ...n, content: c.content })
      setBufs((prev) => (prev[id] ? { ...prev, [id]: { content: c.content, dirty: false } } : prev))
      if (id === activeId) setExternal({ content: c.content, nonce: Date.now() })
    }
    const inCommit = new Set(Object.keys(commit.files))
    const toTrash = nodes.filter((n) => !n.deleted && n.kind === 'file' && !inCommit.has(n.id))
    if (toTrash.length) {
      await db.table<KodNode, string>('nodes').bulkPut(toTrash.map((n) => ({ ...n, deleted: true })))
    }
    setRestorePlan(null)
    setOverlay(null)
    await reload()
    notify(`Commit « ${commit.message} » restauré (${plan.length} fichier(s) impacté(s), garde-fou créé)`)
  }


  const onFindSelect = (m: Match): void => setPendingSel({ start: m.start, end: m.end, nonce: Date.now() })

  const onReplaceOne = (m: Match, repl: string, q: string, opts: FindOpts): void => {
    if (!activeId) return
    const c = activeContent()
    const rep = applyRepl(repl, c.slice(m.start, m.end), q, opts.regex)
    const nc = c.slice(0, m.start) + rep + c.slice(m.end)
    setBufs((prev) => ({ ...prev, [activeId]: { content: nc, dirty: true } }))
    setExternal({ content: nc, nonce: Date.now() })
  }

  const onReplaceAllFile = (q: string, repl: string, opts: FindOpts): number => {
    if (!activeId || !q) return 0
    const r = replaceIn(activeContent(), q, repl, opts)
    if (r.count) {
      setBufs((prev) => ({ ...prev, [activeId]: { content: r.content, dirty: true } }))
      setExternal({ content: r.content, nonce: Date.now() })
      notify(`${r.count} remplacement(s) dans le fichier`)
    }
    return r.count
  }

  const onReplaceProject = (q: string, repl: string, opts: FindOpts): { count: number; files: number } => {
    if (!projectId || !q) return { count: 0, files: 0 }
    void (async () => {
      let count = 0
      let filesN = 0
      for (const n of nodes.filter((x) => !x.deleted && x.kind === 'file')) {
        const c = bufs[n.id]?.content ?? n.content
        const r = replaceIn(c, q, repl, opts)
        if (r.count) {
          count += r.count
          filesN++
          await saveNode({ ...n, content: r.content })
          setBufs((prev) => ({ ...prev, [n.id]: { content: r.content, dirty: prev[n.id]?.dirty ?? false } }))
          if (n.id === activeId) setExternal({ content: r.content, nonce: Date.now() })
        }
      }
      setNodes(await listNodes(projectId, true))
      notify(`${count} remplacement(s) dans ${filesN} fichier(s)`)
    })()
    return { count: 0, files: 0 }
  }


  const downloadBlob = (blob: Blob, filename: string): void => {
    if (typeof URL.createObjectURL !== 'function') {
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

  const onExportZip = async (): Promise<void> => {
    if (!projectId) return
    const pname = projects.find((p) => p.id === projectId)?.name ?? 'projet'
    const blob = await exportProjectZip(pname, nodes)
    downloadBlob(blob, `${safeFileName(pname)}.zip`)
    notify(`Projet « ${pname} » exporté en ZIP (${buildZipEntries(pname, nodes).length} fichiers)`)
  }

  const onImportZip = async (files: File[]): Promise<void> => {
    const f = files[0]
    if (!f) return
    try {
      const plan = await importZipPlan(f, projects.map((p) => p.name))
      const pid = uid()
      await saveProject({ id: pid, name: plan.projectName, createdAt: Date.now() })
      const { nodes: ns } = filesToNodes(plan, pid, uid, Date.now())
      if (ns.length) await db.table<KodNode, string>('nodes').bulkPut(ns)
      await reload()
      notify(`Projet « ${plan.projectName} » importé (${plan.files.length} fichiers) — nouveau projet, rien d'écrasé`)
    } catch (e) {
      notify(`Import ZIP impossible : ${(e as Error).message}`)
    }
  }

  const onCompareFiles = (a: string, b: string): void => {
    setDiffView({ title: `${pathOf(nodes, a)} ↔ ${pathOf(nodes, b)}`, a: contentOf(a), b: contentOf(b) })
  }

  const onShowSnips = async (): Promise<void> => {
    setSnips(((await kv.loadKV('snippets')) as KodSnippet[] | undefined) ?? [])
    setOverlay({ kind: 'snips' })
  }

  const saveSnips = async (list: KodSnippet[]): Promise<void> => {
    await kv.saveKV('snippets', list)
    setSnips(list)
  }

  const onAddSnippet = (lang: string, label: string, body: string): void => {
    void saveSnips([...snips, { id: uid(), lang, label, body }])
    notify(`Extrait « ${label} » ajouté`)
  }

  const onDeleteSnippet = (id: string): void => {
    void saveSnips(snips.filter((s) => s.id !== id))
  }

  const onInsertSnippet = (body: string): void => {
    setOverlay(null)
    setCmd({ id: 'snippet', body, nonce: Date.now() })
  }

  const onExportSnippets = (): void => {
    downloadBlob(new Blob([serializeSnippets(snips)], { type: 'application/json' }), 'kod-extraits.json')
    notify(`${snips.length} extrait(s) exporté(s)`)
  }

  const onImportSnippets = async (files: File[]): Promise<void> => {
    const f = files[0]
    if (!f) return
    try {
      await snapshotBeforeImport()
      const incoming = parseSnippets(await fileToText(f))
      const r = mergeSnippets(snips, incoming)
      await saveSnips(r.merged)
      notify(`Extraits importés : ${r.added} ajouté(s), ${r.skipped} ignoré(s) (doublons), snapshot préalable créé`)
    } catch (e) {
      notify(`Import impossible : ${(e as Error).message}`)
    }
  }

  const onShowTemplates = (): void => setOverlay({ kind: 'templates' })

  const onCreateFromTemplate = (t: KodTemplate): void => {
    if (!projectId) return
    setOverlay(null)
    void (async () => {
      const taken = new Set(nodes.filter((n) => !n.deleted && (n.parentId ?? null) === null).map((n) => n.name.toLowerCase()))
      const name = dedupeName(taken, t.path)
      const titre = name.replace(/\.[^.]+$/, '')
      const n = makeNode(projectId, null, 'file', name, expandTemplate(t.content, { titre }))
      await saveNode(n)
      await reload()
      ensureBuf(n.id)
      if (ui) await patchUi({ openTabs: addTab(ui.openTabs, n.id), activeTab: n.id })
      notify(`Fichier « ${name} » créé depuis le modèle « ${t.label} »`)
    })()
  }

  const COMMANDS: QuickItem[] = [
    { id: 'save', label: 'Enregistrer le fichier actif (Ctrl+S)' },
    { id: 'foldAll', label: 'Replier tous les blocs' },
    { id: 'unfoldAll', label: 'Déplier tous les blocs' },
    { id: 'sortAZ', label: 'Trier les lignes (A → Z)' },
    { id: 'sortZA', label: 'Trier les lignes (Z → A)' },
    { id: 'uniq', label: 'Supprimer les lignes en double' },
    { id: 'tabs2sp', label: 'Tabulations → espaces' },
    { id: 'sp2tabs', label: 'Espaces → tabulations' },
    { id: 'upper', label: 'MAJUSCULES' },
    { id: 'lower', label: 'minuscules' },
    { id: 'cap', label: 'Première lettre en capitale' },
    { id: 'reopen', label: 'Rouvrir le dernier onglet fermé (Ctrl+Shift+T)' },
    { id: 'focus', label: 'Mode focus (éditeur plein écran)' },
    { id: 'typewriter', label: 'Mode machine à écrire' },
    ...HL_THEMES.map((t) => ({ id: `hl:${t.id}`, label: `Thème de coloration : ${t.label}` })),
    ...snips.map((sn) => ({ id: `snip:${sn.id}`, label: `✂️ ${sn.label} (${sn.lang})` }))
  ]

  const quickItems = (): QuickItem[] => {
    if (!overlay) return []
    if (overlay.kind === 'files') return nodes.filter((n) => !n.deleted && n.kind === 'file').map((n) => ({ id: n.id, label: n.name, hint: pathOf(nodes, n.id) }))
    if (overlay.kind === 'symbols' && activeId) {
      const name = nodes.find((n) => n.id === activeId)?.name ?? ''
      return symbolIndex(activeContent(), langOf(name)).map((s) => ({ id: `sym:${s.line}`, label: `${s.name} — ligne ${s.line + 1}`, hint: s.kind }))
    }
    if (overlay.kind === 'commands') return COMMANDS
    return []
  }

  const onQuickPick = (id: string): void => {
    if (!overlay) return
    setOverlay(null)
    if (overlay.kind === 'files') {
      onOpenFile(id)
      return
    }
    if (overlay.kind === 'symbols' && id.startsWith('sym:') && activeId) {
      setGoto({ nodeId: activeId, line: Number(id.slice(4)), nonce: Date.now() })
      return
    }
    if (overlay.kind !== 'commands') return
    if (id === 'save' && activeId) void onSaveNode(activeId, activeContent())
    else if (id === 'reopen') onReopenTab()
    else if (id === 'focus' && ui) void patchUi({ focus: !ui.focus })
    else if (id === 'typewriter' && ui) void patchUi({ typewriter: !ui.typewriter })
    else if (id.startsWith('hl:')) void patchUi({ hlTheme: id.slice(3) })
    else if (id.startsWith('snip:')) {
      const sn = snips.find((x) => `snip:${x.id}` === id)
      if (sn) setCmd({ id: 'snippet', body: sn.body, nonce: Date.now() })
    } else setCmd({ id, nonce: Date.now() })
  }

  const onGotoLine = (line: number): void => {
    setOverlay(null)
    if (activeId) setGoto({ nodeId: activeId, line: line - 1, nonce: Date.now() })
  }

  const defFiles: DefFile[] = nodes
    .filter((n) => !n.deleted && n.kind === 'file')
    .map((n) => ({ id: n.id, path: pathOf(nodes, n.id).replace(/^\//, ''), content: bufs[n.id]?.content ?? n.content }))

  const defIndex = buildIndex(
    defFiles,
    langOf,
    (p) => p.split('/').pop() ?? p
  )

  const onGotoDef = (word: string, offset: number): void => {
    if (!activeId) return
    const content = activeContent()
    const spec = importSpecAtOffset(content, offset)
    if (spec && spec.startsWith('.')) {
      const f = resolveImport(spec, pathOf(nodes, activeId).replace(/^\//, ''), defFiles)
      if (f) {
        onOpenFile(f.id)
        setGoto({ nodeId: f.id, line: 0, nonce: Date.now() })
        return
      }
    }
    const hit = findDef(defIndex, word, activeId)
    if (hit) {
      if (hit.id !== activeId) onOpenFile(hit.id)
      setGoto({ nodeId: hit.id, line: hit.line - 1, nonce: Date.now() })
      return
    }
    notify(`Aucune définition trouvée pour « ${word} »`)
  }

  useEffect(() => {
    if (!activeId) return
    const name = nodes.find((n) => n.id === activeId)?.name ?? ''
    const c = bufs[activeId]?.content ?? nodes.find((n) => n.id === activeId)?.content ?? ''
    const t = setTimeout(() => {
      void syntaxIssues(c, langOf(name)).then(setSynIssues).catch(() => setSynIssues([]))
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, bufs[activeId]?.content])

  const statIssues = activeId ? staticIssues(bufs[activeId]?.content ?? nodes.find((n) => n.id === activeId)?.content ?? '') : []
  const probs: KodIssue[] = [...statIssues, ...synIssues]
  useDismiss('kodprobs', overlay?.kind === 'probs', () => setOverlay(null))

  const onImportFiles = async (files: File[]): Promise<void> => {
    if (!projectId) {
      notify('Aucun projet actif')
      return
    }
    if (!files.length) return
    const rootNames = nodes.filter((n) => !n.deleted && (n.parentId ?? null) === null).map((n) => n.name)
    const plans = planImports(
      files.map((f) => ({ name: f.name, size: f.size })),
      rootNames
    )
    let ok = 0
    let skipped = 0
    for (let i = 0; i < files.length; i++) {
      const p = plans[i]
      if (p.skipped) {
        skipped++
        continue
      }
      const content = p.image ? await fileToDataURL(files[i]) : await fileToText(files[i])
      await saveNode(makeNode(projectId, null, 'file', p.name, content))
      ok++
    }
    await reload()
    if (ok && skipped) notify(`${ok} fichier(s) importé(s), ${skipped} ignoré(s) (> 8 Mo)`)
    else if (ok) notify(`${ok} fichier(s) importé(s) 📥`)
    else if (skipped) notify(`${skipped} fichier(s) ignoré(s) (> 8 Mo)`)
  }

  const importRef = useRef<(files: File[]) => Promise<void>>(async () => {})
  importRef.current = onImportFiles

  useEffect(() => {
    const over = (e: DragEvent): void => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault()
    }
    const drop = (e: DragEvent): void => {
      const fs = e.dataTransfer?.files
      if (fs && fs.length) {
        e.preventDefault()
        void importRef.current([...fs])
      }
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])

  const tree: TreeNode[] = buildTree(nodes.filter((n) => !n.deleted))
  const trash = nodes.filter((n) => n.deleted)
  const dirtyMap: Record<string, boolean> = {}
  for (const [id, b] of Object.entries(bufs)) if (b.dirty) dirtyMap[id] = true
  const tabNodes = [...nodes.filter((n) => !n.deleted), ...diskFiles.map((f) => diskPseudoNode(f.key)), ...Object.keys(loose).map((k) => diskPseudoNode(k))]
  const splitNode = ui && ui.split !== 'none' && ui.splitTab ? tabNodes.find((n) => n.id === ui.splitTab) : undefined
  const onZoom = (d: number): void => {
    if (!ui) return
    void patchUi({ fontSize: Math.min(24, Math.max(10, ui.fontSize + d)) })
  }
  const onSplitTab = (id: string, dir: 'v' | 'h'): void => {
    if (!ui) return
    ensureBuf(id)
    void patchUi({ split: dir, splitTab: id })
    notify(dir === 'v' ? 'Volet vertical ouvert à droite' : 'Volet horizontal ouvert en bas')
  }
  const mainEditor = ui && activeNode ? (
    <Editor
      node={activeNode}
      ui={ui}
      keys={keys}
      initialContent={bufs[activeNode.id]?.content ?? activeNode.content}
      initialDirty={bufs[activeNode.id]?.dirty ?? false}
      bookmarks={ui.bookmarks[activeNode.id] ?? []}
      goto={goto && goto.nodeId === activeNode.id ? { line: goto.line, nonce: goto.nonce } : null}
      pendingSel={pendingSel}
      external={external}
      cmd={cmd}
      onEdit={onEditBuf}
      onSave={(id, c) => void onSaveNode(id, c)}
      onToggleBookmark={onToggleBookmark}
      onGotoDef={onGotoDef}
      onZoom={onZoom}
      readOnly={new Blob([activeContent()]).size > BIG_FILE_BYTES}
    />
  ) : null

  const sidebar = ui ? (
    <>
    <Sidebar
      projects={projects}
      projectId={projectId}
      tree={tree}
      expanded={ui.expanded}
      trash={trash}
      allNodes={nodes}
      onSelectProject={(id) => void onSelectProject(id)}
      onAddProject={onAddProject}
      onRenameProject={onRenameProject}
      onDeleteProject={onDeleteProject}
      onToggleExpand={onToggleExpand}
      onCreateNode={onCreateNode}
      onRenameNode={onRenameNode}
      onTrashNode={onTrashNode}
      onRestoreNode={onRestoreNode}
      onPurgeTrash={onPurgeTrash}
      onMoveNode={onMoveNode}
      onOpenFile={onOpenFile}
      onImportFiles={(files) => void onImportFiles(files)}
      gitDirty={gitDirty}
      onImportZip={(files) => void onImportZip(files)}
      onCompareFiles={onCompareFiles}
    />
    <DiskPanel
      dirName={dirHandle?.name ?? null}
      tree={diskTree}
      expanded={ui.expanded}
      extChanged={extChanged}
      onOpenDir={() => void onOpenDiskDir()}
      onOpenFiles={() => void onOpenDiskFiles()}
      onRescan={() => void onRescanDisk()}
      onToggleDir={(k) => void patchUi({ expanded: ui.expanded.includes(k) ? ui.expanded.filter((x) => x !== k) : [...ui.expanded, k] })}
      onOpenFile={(k) => void onOpenDiskFile(k)}
      onReloadExternal={() => void onReloadExternal()}
    />
    </>
  ) : (
    <p className="kd-side-label">Projets</p>
  )

  // Commandes réelles de la barre commune (lot 6) : recherche fichier/projet, sauvegarde ZIP du projet
  const pname = projects.find((p) => p.id === projectId)?.name ?? 'projet'
  const commands: AppCommands = {
    search: projectId
      ? [
          ...(activeNode
            ? [{ id: 'file', label: `Dans le fichier « ${activeNode.name} »`, placeholder: 'Rechercher dans le fichier…', run: (q: string) => setOverlay((o) => (o?.kind === 'find' ? { ...o, q } : { kind: 'find', q })) }]
            : []),
          { id: 'project', label: `Dans tout le projet « ${pname} »`, placeholder: 'Rechercher dans tous les fichiers…', run: (q: string) => setOverlay((o) => (o?.kind === 'gfind' ? { ...o, q } : { kind: 'gfind', q })) }
        ]
      : [],
    contentExports: projectId
      ? [{ id: 'zip', label: `Exporter le projet « ${pname} » (ZIP restaurable)`, hint: `${safeFileName(pname)}.zip`, run: () => void onExportZip() }]
      : [],
    help: [
      {
        title: 'Kod',
        items: [
          { keys: 'Ctrl+S', label: 'enregistrer le fichier' },
          { keys: 'Ctrl+F / Ctrl+H', label: 'rechercher / remplacer dans le fichier' },
          { keys: 'Ctrl+Maj+F', label: 'rechercher dans tout le projet' },
          { keys: 'Ctrl+P / Ctrl+K / Ctrl+G', label: 'aller au fichier / palette / ligne' },
          { keys: 'Ctrl+Maj+T', label: 'rouvrir l’onglet fermé' },
          { keys: 'Ctrl+D / Ctrl+Maj+L', label: 'dupliquer l’occurrence / toutes les occurrences' },
          { keys: 'Ctrl+/ / Ctrl+Maj+D', label: 'commenter / dupliquer la ligne' },
          { keys: 'Alt+↑ / ↓', label: 'déplacer la ligne' },
          { keys: 'Ctrl+F12', label: 'aller à la définition' },
          { keys: 'Échap', label: 'ferme les popovers' }
        ]
      }
    ]
  }

  return (
    <AppShell
      appId="kod"
      appName="Kod"
      logo={app.logo!}
      hideChrome={!!ui?.focus}
      commands={commands}
      nativeFind
      sidebarStart={{
        create: <button type="button" className="app-sidebar-link" disabled={!projectId} onClick={() => { setNewFileError(''); setNewFileName('') }}>Nouveau fichier</button>,
        import: <button type="button" className="app-sidebar-link" onClick={() => void onOpenDiskFiles()}>Ouvrir des fichiers</button>
      }}
      sidebar={ui?.focus ? undefined : sidebar}
      mainClass="blocs-main kd-main"
      settingsPanel={
        ui ? (
          <SettingsPanel
            ui={ui}
            keymap={keys}
            onPatchUi={(p) => void patchUi(p)}
            onSaveKeymap={(km) => {
              void kv.saveKV('keymap', km)
              setKeys(kmOf(km))
            }}
          />
        ) : undefined
      }
    >
      {ui && openTabs.length > 0 && (
        <TabsBar
          nodes={tabNodes}
          openTabs={openTabs}
          activeTab={activeId}
          pinned={ui.pinned}
          dirty={dirtyMap}
          bookmarks={ui.bookmarks}
          onActivate={(id) => onOpenFile(id)}
          onClose={onCloseTab}
          onPin={onPinTab}
          onMoveTab={onMoveTab}
          onCloseOthers={onCloseOthers}
          onCloseRight={onCloseRight}
          onReopen={onReopenTab}
          closedCount={ui.closedTabs.length}
          onNewFile={onNewFile}
          onGoBookmark={onGoBookmark}
          probsCount={probs.length}
          onShowProblems={() => setOverlay({ kind: 'probs' })}
          onShowHist={onShowHist}
          onShowGit={onShowGit}
          onShowSnips={() => void onShowSnips()}
          onShowTemplates={onShowTemplates}
          onShowStats={() => setOverlay({ kind: 'stats' })}
          canSaveAs={!!activeId?.startsWith('real:')}
          onSaveAs={() => void onSaveAs()}
          onSplit={onSplitTab}
        />
      )}
      {overlay?.kind === 'find' && activeNode && (
        <FindBar
          content={activeContent()}
          initialReplace={!!overlay.replace}
          initialQ={overlay.q}
          onClose={() => setOverlay(null)}
          onSelect={onFindSelect}
          onReplaceOne={onReplaceOne}
          onReplaceAll={onReplaceAllFile}
        />
      )}
      {overlay?.kind === 'gfind' && (
        <ProjectFind
          nodes={nodes.filter((n) => !n.deleted)}
          tree={tree}
          initialQ={overlay.q}
          getContent={(id) => bufs[id]?.content ?? nodes.find((n) => n.id === id)?.content ?? ''}
          onClose={() => setOverlay(null)}
          onOpenAt={(id, line) => {
            onOpenFile(id)
            setGoto({ nodeId: id, line, nonce: Date.now() })
            setOverlay(null)
          }}
          onReplaceAll={onReplaceProject}
        />
      )}
      {overlay?.kind === 'probs' && (
        <div className="kd-overlay kd-quick" data-pop="kodprobs" role="dialog" aria-label="Problèmes">
          <div className="kd-find-row">
            <strong>⚠ Problèmes ({probs.length})</strong>
            <button type="button" className="kd-mini" aria-label="Fermer les problèmes" onClick={() => setOverlay(null)}>
              ✕
            </button>
          </div>
          <ul className="kd-quick-list">
            {probs.length === 0 && <li className="kd-muted">Aucun problème. 🎉</li>}
            {probs.map((p, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-label={`Problème ligne ${p.line} : ${p.msg}`}
                  onClick={() => {
                    setOverlay(null)
                    if (activeId) setGoto({ nodeId: activeId, line: p.line - 1, nonce: Date.now() })
                  }}
                >
                  <span>
                    L{p.line}:{p.col} {p.msg}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {overlay?.kind === 'hist' && activeNode && (
        <HistoryPanel versions={versions} onClose={() => setOverlay(null)} onRestore={(v) => void onRestoreVersion(v)} onCompare={onCompareVersion} />
      )}
      {overlay?.kind === 'git' && (
        <GitPanel
          branch={branch}
          branches={branches}
          commits={commits}
          activeName={activeNode?.name ?? null}
          onClose={() => setOverlay(null)}
          onCommitProject={(m) => void onCommitProject(m)}
          onCommitFile={(m) => void onCommitFile(m)}
          onNewBranch={(n) => void onNewBranch(n)}
          onSwitchBranch={(n) => void onSwitchBranch(n)}
          onDeleteBranch={(id) => void onDeleteBranch(id)}
          onRestoreCommit={onRestoreCommit}
        />
      )}
      {diffView && <DiffView title={diffView.title} a={diffView.a} b={diffView.b} onClose={() => setDiffView(null)} />}
      {conflict && (
        <ConflictDialog
          name={conflict.name}
          onKeep={() => resolveConflict('keep')}
          onTake={() => resolveConflict('take')}
          onCompare={() => resolveConflict('compare')}
          onClose={() => resolveConflict('keep')}
        />
      )}
      {restorePlan && (
        <RestoreConfirm commit={restorePlan.commit} plan={restorePlan.plan} onConfirm={() => void onConfirmRestore()} onClose={() => setRestorePlan(null)} />
      )}
      {overlay?.kind === 'snips' && (
        <SnippetsPanel
          snippets={snips}
          onClose={() => setOverlay(null)}
          onAdd={onAddSnippet}
          onDelete={onDeleteSnippet}
          onInsert={onInsertSnippet}
          onExport={onExportSnippets}
          onImportFile={(files) => void onImportSnippets(files)}
        />
      )}
      {overlay?.kind === 'templates' && <TemplatesPanel onClose={() => setOverlay(null)} onPick={onCreateFromTemplate} />}
      {overlay?.kind === 'stats' && <StatsPanel stats={projectStats(nodes, contentOf)} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'commands' && (
        <CommandPalette
          commands={COMMANDS.map((c) => ({ id: c.id, label: c.label, hint: c.hint, run: () => onQuickPick(c.id) }))}
          onClose={() => setOverlay(null)}
          title="Palette de commandes (Ctrl+K)"
        />
      )}
      {overlay && (overlay.kind === 'files' || overlay.kind === 'symbols' || overlay.kind === 'goto') && (
        <QuickOpen
          mode={overlay.kind}
          items={quickItems()}
          title={overlay.kind === 'files' ? 'Aller au fichier (Ctrl+P)' : overlay.kind === 'symbols' ? 'Aller au symbole (Ctrl+Shift+O)' : 'Aller à la ligne (Ctrl+G)'}
          onPick={onQuickPick}
          onGotoLine={onGotoLine}
          onClose={() => setOverlay(null)}
        />
      )}
      {ui && activeNode ? (
        splitNode ? (
          <div className={`kd-splits ${ui.split}`}>
            <div className="kd-split-pane">{mainEditor}</div>
            <div className="kd-split-pane">
              <div className="kd-split-head">
                <span className="kd-split-name">{splitNode.name}</span>
                <button type="button" className="kd-mini" aria-label="Fermer le volet" onClick={() => void patchUi({ split: 'none', splitTab: null })}>✕</button>
              </div>
              <Editor
                node={splitNode}
                ui={ui}
                keys={keys}
                initialContent={contentOf(splitNode.id)}
                initialDirty={bufs[splitNode.id]?.dirty ?? false}
                bookmarks={ui.bookmarks[splitNode.id] ?? []}
                goto={null}
                pendingSel={null}
                external={null}
                cmd={null}
                onEdit={onEditBuf}
                onSave={(id, c) => void onSaveNode(id, c)}
                onToggleBookmark={onToggleBookmark}
                onGotoDef={onGotoDef}
                onZoom={onZoom}
                readOnly={new Blob([contentOf(splitNode.id)]).size > BIG_FILE_BYTES}
              />
            </div>
          </div>
        ) : (
        <div className="kd-editor-row">
          <div className="kd-editor-col">
        {mainEditor}
          </div>
          {ui.showPreview && pkind && (
            <div className="kd-preview" aria-label={`Aperçu de ${activeNode.name}`}>
              {pkind === 'md' && <div className="kd-md" dangerouslySetInnerHTML={{ __html: renderMd(activeContent()) }} />}
              {pkind === 'html' && <iframe title={`Aperçu ${activeNode.name}`} sandbox="" srcDoc={activeContent()} />}
              {pkind === 'svg' && <div className="kd-md" dangerouslySetInnerHTML={{ __html: renderPreview(activeContent(), 'svg') }} />}
              {pkind === 'img' && <img alt={activeNode.name} src={activeContent()} />}
            </div>
          )}
          {(ui.showMinimap || ui.showPlan) && !ui.focus && (
            <div className="kd-sidepanel">
              {ui.showMinimap && (
                <div className="kd-minimap" aria-label="Minimap">
                  {activeContent().split('\n').map((l, i) => (
                    <button key={i} type="button" className="kd-mm-line" aria-label={`Minimap ligne ${i + 1}`} onClick={() => setGoto({ nodeId: activeNode.id, line: i, nonce: Date.now() })}>
                      {l.slice(0, 60)}
                    </button>
                  ))}
                </div>
              )}
              {ui.showPlan && (
                <ul className="kd-plan">
                  {symbolIndex(activeContent(), langOf(activeNode.name)).map((sym) => (
                    <li key={`${sym.line}:${sym.name}`}>
                      <button type="button" aria-label={`Plan ${sym.name} ligne ${sym.line + 1}`} onClick={() => setGoto({ nodeId: activeNode.id, line: sym.line, nonce: Date.now() })}>
                        {sym.kind} {sym.name} — L{sym.line + 1}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        )
      ) : (
        <section className="kd-view">
          <h2>{projects.find((p) => p.id === projectId)?.name ?? 'Kod'}</h2>
          <p className="kd-muted">
            {tree.filter((n) => n.kind === 'file').length} fichier(s) à la racine du projet. Ouvre un fichier dans l’arbre pour l’éditer.
          </p>
        </section>
      )}
      {newFileName !== null && <div className="modal-overlay">
        <form className="modal skouar-form-dialog" data-pop="kod-new-file" role="dialog" aria-modal="true" aria-label="Nouveau fichier"
          onSubmit={(event) => {
            event.preventDefault()
            const error = onCreateNode(null, 'file', newFileName, true)
            if (error) setNewFileError(error)
            else setNewFileName(null)
          }}>
          <div className="modal-head">
            <strong>Nouveau fichier</strong>
            <button type="button" className="db-btn" aria-label="Fermer" onClick={() => setNewFileName(null)}>×</button>
          </div>
          <label className="settings-field">
            <span>Nom du fichier</span>
            <input autoFocus className="db-input" placeholder="index.html" value={newFileName} onChange={(event) => setNewFileName(event.target.value)} />
          </label>
          {newFileError && <p role="alert" className="kd-err">{newFileError}</p>}
          <div className="modal-actions">
            <button type="button" className="db-btn" onClick={() => setNewFileName(null)}>Annuler</button>
            <button type="submit" className="db-btn primary" disabled={!newFileName.trim()}>Créer le fichier</button>
          </div>
        </form>
      </div>}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppShell>
  )
}

function trashIds2(nodes: KodNode[]): string[] {
  return nodes.filter((n) => n.deleted).map((n) => n.id)
}
