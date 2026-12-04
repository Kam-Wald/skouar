import { ChevronRight, FileText, Image as ImageIcon, MoreHorizontal, Plus, SmilePlus } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { useDismiss } from '../../shared/useDismiss'
import { snapshotBeforeImport } from '../../shared/backup'
import { getHome, setHome, pruneTrash, newPage, migrateLegacy, openWorkspace, selectPage, type LegacyWorkspace } from './store'
import BlockList from './BlockList'
import { cloneBlocks, patchTree } from './blockEditing'
import type { Block, Page } from './types'
import { usePageSave } from './usePageSave'
import { TemplatePicker } from './WorkspacePanels'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { instantiateTemplate, tasksDue, workspaceGraph, workspaceSearch } from './workspaceLogic'
import { listVersions, restoreVersion, stepHistory, type PageVersion } from './versions'
import { descendantsOf, flattenBlocks } from './tree'
import { CoverPicker, PageCover, PageIcon } from './PageCover'
import { PageIconPicker } from './PageIconPicker'
import { revealBlock } from './pageNavigation'
import { plainText } from './blockEditing'
import type { TemplateSpec } from './templates'
import '../../styles/14-karneto.css'

const BackupPanel = lazy(() => import('./BackupPanel'))
const GraphView = lazy(() => import('../skrid/parts/GraphView'))

type Workspace = Awaited<ReturnType<typeof openWorkspace>>
const LOGO = `${import.meta.env.BASE_URL}app-icons/calepin.svg`
const HELP = [{ title: 'Pages', items: [{ keys: 'Tab', label: 'Parcourir les commandes' }, { keys: 'Entrée', label: 'Ajouter un bloc depuis un paragraphe' }] }]

function breadcrumbOf(pages: Page[], current: Page): Page[] {
  const chain: Page[] = []
  const guard = new Set<string>()
  let p: Page | undefined = current
  while (p && !guard.has(p.id)) {
    guard.add(p.id)
    chain.unshift(p)
    p = pages.find((x) => x.id === p?.parentId)
  }
  return chain
}

function orderedPages(pages: Page[]): Page[] {
  return pages.map((page, index) => ({ page, order: page.treeOrder ?? index }))
    .sort((a, b) => a.order - b.order).map(({ page }) => page)
}

function pageRows(pages: Page[], collapsed: ReadonlySet<string>) {
  const byParent = new Map<string | null, Page[]>()
  const ids = new Set(pages.map((page) => page.id))
  for (const page of orderedPages(pages)) {
    const parent = page.parentId && ids.has(page.parentId) ? page.parentId : null
    const siblings = byParent.get(parent) ?? []
    siblings.push(page)
    byParent.set(parent, siblings)
  }
  const seen = new Set<string>()
  const hidden = new Set<string>()
  const rows: { page: Page; depth: number }[] = []
  const visit = (page: Page, depth: number) => {
    if (seen.has(page.id)) return
    seen.add(page.id)
    rows.push({ page, depth })
    if (collapsed.has(page.id)) {
      for (const descendant of descendantsOf(pages, page.id)) hidden.add(descendant.id)
    } else for (const child of byParent.get(page.id) ?? []) visit(child, depth + 1)
  }
  for (const page of byParent.get(null) ?? []) visit(page, 0)
  for (const page of orderedPages(pages)) if (!hidden.has(page.id)) visit(page, 0)
  return rows
}

export default function KarnetoApp() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const markdownInput = useRef<HTMLInputElement>(null)
  const workspaceRef = useRef<Workspace | null>(null)
  workspaceRef.current = workspace
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [backupReady, setBackupReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'page' | 'workspace'>('workspace')
  const [view, setView] = useState<'page' | 'today' | 'graph' | 'trash' | 'dashboard'>('page')
  const [templateOpen, setTemplateOpen] = useState(false)
  const [iconPickerOpen, setIconPickerOpen] = useState(false)
  const [coverPickerOpen, setCoverPickerOpen] = useState(false)
  const [pageMenuOpen, setPageMenuOpen] = useState(false)
  useDismiss('karneto-page-menu', pageMenuOpen, () => setPageMenuOpen(false))
  const [collapsedPages, setCollapsedPages] = useState<Set<string>>(new Set())
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [dropPage, setDropPage] = useState<{ id: string; place: 'before' | 'inside' | 'after' } | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [focus, setFocus] = useState(false)
  const [target, setTarget] = useState<string | null>(null)
  const [visited, setVisited] = useState<string[]>([])
  const [position, setPosition] = useState(-1)
  const [versionRows, setVersionRows] = useState<PageVersion[] | null>(null)
  const [confirmVersion, setConfirmVersion] = useState<PageVersion | null>(null)
  const [tagFilter, setTagFilter] = useState('')
  const [lastTrashed, setLastTrashed] = useState<string[]>([])
  const [permanent, setPermanent] = useState<string | null>(null)
  const [tagName, setTagName] = useState('')
  const [reminderPermission, setReminderPermission] = useState(() => typeof Notification === 'undefined' ? 'denied' : Notification.permission)
  const [wholeWord, setWholeWord] = useState(false)
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [replacement, setReplacement] = useState('')
  const [matchAt, setMatchAt] = useState(0)
  const { queue, flush, status, savedAt } = usePageSave()

  useEffect(() => {
    let alive = true
    void openWorkspace().then(async (initial) => {
      if (initial.recovery) return initial
      await pruneTrash()
      return openWorkspace()
    }).then((data) => {
      if (alive) {
        setWorkspace(data)
        void getHome().then((home) => {
          if (!alive) return
          if (home === 'today') setView('today')
          else if (home && data.pages.some((page) => page.id === home && !page.deletedAt)) {
            setWorkspace((previous) => previous && { ...previous, currentId: home })
          }
          const initial = home && data.pages.some((page) => page.id === home && !page.deletedAt)
            ? home : data.currentId ?? data.pages.find((page) => !page.deletedAt)?.id
          if (initial) { setVisited([initial]); setPosition(0) }
        }).catch(() => {})
      }
    }).catch(() => {
      if (alive) setError('Lecture de Karneto impossible. Réessaie pour rouvrir tes données.')
    })
    return () => { alive = false }
  }, [loadAttempt])

  const migrate = async (recovery: LegacyWorkspace) => {
    setBusy(true)
    setError('')
    try {
      if (!(await flush())) return
      if (!backupReady && await snapshotBeforeImport() === 'download') {
        setBackupReady(true)
        return
      }
      await migrateLegacy(recovery, Boolean(workspace?.pages.length))
      setWorkspace(await openWorkspace())
      setBackupReady(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Migration de Karneto impossible.')
    } finally {
      setBusy(false)
    }
  }

  useCmdK(true, () => setPaletteOpen((previous) => !previous))
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && focus) setFocus(false)
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [focus])

  const live = useMemo(() => (workspace?.pages ?? []).filter((page) => !page.deletedAt), [workspace?.pages])
  const current = live.find((page) => page.id === workspace?.currentId) ?? live[0]
  const canEdit = workspace && (!workspace.recovery || live.length > 0) && !busy
  const matches = useMemo(() => workspaceSearch(scope === 'page' ? current ? [current] : [] : live, query), [current, live, query, scope])
  const graph = useMemo(() => view === 'graph' || view === 'dashboard' ? workspaceGraph(live) : null, [live, view])
  const due = useMemo(() => view === 'today' ? tasksDue(live) : [], [view, live])
  const tags = useMemo(() => [...new Set(live.flatMap((page) => page.tags ?? []))].sort(), [live])

  useEffect(() => {
    if (!target || view !== 'page') return
    const handle = requestAnimationFrame(() => revealBlock(target, query))
    return () => cancelAnimationFrame(handle)
  }, [target, current?.id, view, query])

  const update = (page: Page) => {
    const next = { ...page, updatedAt: Date.now() }
    queue(next)
    const previous = workspaceRef.current
    if (!previous) return
    workspaceRef.current = { ...previous, pages: previous.pages.map((item) => item.id === next.id ? next : item) }
    setWorkspace(workspaceRef.current)
  }

  const choose = async (id: string, blockId: string | null = null, historyPosition?: number) => {
    if (!(await flush())) return
    try {
      const openedAt = Date.now()
      await selectPage(id, openedAt)
      setWorkspace((previous) => previous && {
        ...previous, currentId: id,
        pages: previous.pages.map((item) => item.id === id ? { ...item, lastOpened: openedAt } : item)
      })
      if (historyPosition !== undefined) setPosition(historyPosition)
      else if (visited[position] !== id) {
        const next = [...visited.slice(0, position + 1), id]
        setVisited(next)
        setPosition(next.length - 1)
      }
      setView('page')
      setIconPickerOpen(false)
      setCoverPickerOpen(false)
      setTarget(blockId)
      setPaletteOpen(false)
      setVersionRows(null)
      setConfirmVersion(null)
    } catch {
      setError('Impossible de mémoriser la page sélectionnée.')
    }
  }

  const create = async (template?: TemplateSpec, imported?: Page, parentId?: string) => {
    if (!canEdit || !(await flush())) return
    const page = imported ?? (template ? instantiateTemplate(template) : newPage())
    if (parentId) page.parentId = parentId
    setTemplateOpen(false)
    queue(page)
    setWorkspace((previous) => previous && { ...previous, pages: [...previous.pages, page], currentId: page.id })
    await choose(page.id)
  }

  const paletteCommands = useMemo<PaletteCommand[]>(() => [
    { id: '__new', label: 'Nouvelle page ou modèle', icon: <Plus size={15} aria-hidden />, keywords: 'créer nouvelle page modèle template', run: () => { setPaletteOpen(false); setTemplateOpen(true) } },
    ...live.map((p) => ({
      id: p.id,
      label: p.title || 'Sans titre',
      icon: <PageIcon page={p} size={15} />,
      keywords: p.blocks.map((b) => plainText(b.text ?? '')).join(' ').slice(0, 300),
      run: () => void choose(p.id, null)
    }))
  ], [live])

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
      const next = position + (event.key === 'ArrowLeft' ? -1 : 1)
      if (!visited[next]) return
      event.preventDefault()
      void choose(visited[next], null, next)
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  })

  const historyStep = async (direction: 'undo' | 'redo') => {
    if (!current || !(await flush())) return
    try {
      const page = await stepHistory(current.id, direction)
      if (page) setWorkspace((previous) => previous && { ...previous, pages: previous.pages.map((item) => item.id === page.id ? page : item) })
    } catch { setError('Impossible de mettre à jour l’historique de la page.') }
  }

  const movePage = (page: Page, parentId: string | null) => {
    if (parentId === page.id || descendantsOf(live, page.id).some((item) => item.id === parentId)) return
    update({ ...page, parentId })
  }

  const placePage = (page: Page, target: Page, place: 'before' | 'inside' | 'after') => {
    if (page.id === target.id || descendantsOf(live, page.id).some((item) => item.id === target.id)) return
    const parentId = place === 'inside' ? target.id : target.parentId ?? null
    const siblings = orderedPages(live).filter((item) => item.id !== page.id && (item.parentId ?? null) === parentId)
    const targetIndex = siblings.findIndex((item) => item.id === target.id)
    const position = place === 'inside' ? siblings.length : targetIndex + (place === 'after' ? 1 : 0)
    const rank = (item: Page) => item.treeOrder ?? live.indexOf(item)
    const before = siblings[position - 1]
    const after = siblings[position]
    const low = before ? rank(before) : after ? rank(after) - 2 : 0
    const high = after ? rank(after) : low + 2
    if (low >= high || (low + high) / 2 === low || (low + high) / 2 === high) {
      siblings.splice(position, 0, page)
      for (const [index, item] of siblings.entries()) update({ ...item, parentId, treeOrder: index })
    } else update({ ...page, parentId, treeOrder: (low + high) / 2 })
    void flush()
    if (place === 'inside') setCollapsedPages((previous) => {
      const next = new Set(previous)
      next.delete(target.id)
      return next
    })
  }

  const trashPage = (page: Page) => {
    const items = [page, ...descendantsOf(live, page.id)].filter((item) => !item.deletedAt)
    const ids = items.map((item) => item.id)
    const at = Date.now()
    for (const item of items) update({ ...item, deletedAt: at })
    setLastTrashed(ids)
  }

  const requestReminders = () => {
    if (typeof Notification !== 'undefined') void Notification.requestPermission().then(setReminderPermission).catch(() => setReminderPermission('denied'))
  }

  useEffect(() => {
    if (typeof Notification === 'undefined' || reminderPermission !== 'granted' || !canEdit) return
    const check = () => {
      for (const { page, block, at } of tasksDue(workspaceRef.current?.pages.filter((entry) => !entry.deletedAt) ?? [])) {
        if (at > Date.now() || block.notified) continue
        try {
          new Notification(plainText(block.text) || 'Tâche Karneto', { body: page.title, tag: `karneto:${block.id}` })
          const latest = workspaceRef.current?.pages.find((entry) => entry.id === page.id)
          if (latest) update({ ...latest, blocks: patchTree(latest.blocks, block.id, { notified: true }) })
        } catch { return }
      }
    }
    check()
    const timer = setInterval(check, 30000)
    return () => clearInterval(timer)
  })

  const restorePages = (ids: string[]) => {
    for (const page of workspaceRef.current?.pages ?? []) {
      if (ids.includes(page.id)) update({ ...page, deletedAt: null })
    }
    setLastTrashed([])
  }

  const replaceMatches = (all: boolean) => {
    if (!current || !query) return
    const literal = [...query].map((char) => ['\\', '^', '$', '.', '*', '+', '?', '(', ')', '[', ']', '{', '}', '|'].includes(char) ? '\\' + char : char).join('')
    const pattern = new RegExp(wholeWord ? `(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])` : literal, caseSensitive ? 'gu' : 'giu')
    const candidates = flattenBlocks(current.blocks).filter((block) => plainText(block.text).match(pattern))
    const selection = all ? candidates : candidates.slice(matchAt % Math.max(1,candidates.length), matchAt % Math.max(1,candidates.length) + 1)
    if (!selection.length) return
    let blocks = current.blocks
    for (const item of selection) {
      const text = plainText(item.text)
      const matcher = new RegExp(pattern.source, all ? pattern.flags : pattern.flags.replace('g',''))
      const value = text.replace(matcher, () => replacement)
      blocks = patchTree(blocks, item.id, { text: value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>') })
    }
    update({ ...current, blocks })
  }

  if (!workspace && !error) return <AppSkeleton />

  return (
    <AppShell
      appId="karneto"
      appName="Karneto"
      logo={LOGO}
      onLeave={flush}
      beforeBackup={flush}
      hideChrome={focus}
      mainClass="blocs-main kn-main"
      contextTitle={current?.title}
      status={live.length + (live.length === 1 ? ' page' : ' pages')}
      settingsPanel={<Suspense fallback={<p role="status">Chargement…</p>}>
        <BackupPanel flush={flush} reopened={async () => {
          setWorkspace(await openWorkspace())
          setView('page')
          setVersionRows(null)
          setConfirmVersion(null)
        }}/>
      </Suspense>}
      commands={{
        search: [
          { id: 'page', label: 'Dans cette page', run: (value) => { setScope('page'); setQuery(value); setMatchAt(0) } },
          { id: 'workspace', label: 'Dans Karneto', run: (value) => { setScope('workspace'); setQuery(value); setMatchAt(0) } }
        ],
        contentExports: view === 'page' && current ? (['md', 'html', 'pdf'] as const).map((format) => ({
          id: format, label: `Exporter cette page en ${format === 'md' ? 'Markdown' : format.toUpperCase()}`,
          run: () => void import('./pageFiles').then(({ exportPage }) => exportPage(current, format)).catch(() => setError('Export impossible.'))
        })) : [],
        backups: [{ id: 'karneto', label: 'Sauvegarder Karneto en JSON', run: () => void (async () => {
          if (await flush()) await (await import('./workspaceBackup')).exportWorkspace()
        })().catch(() => setError('Export Karneto impossible.')) }],
        help: HELP
      }}
      sidebarStart={{
        home: { onClick: () => setView('today'), current: view === 'today' },
        create: <button type="button" className="app-sidebar-link" data-pop="karneto-templates" aria-expanded={templateOpen} disabled={!canEdit} onClick={() => setTemplateOpen(!templateOpen)}>Nouvelle page</button>,
        import: <button type="button" className="app-sidebar-link" disabled={!canEdit} onClick={() => markdownInput.current?.click()}>Importer Markdown</button>
      }}
      sidebar={
        <nav className="kn-pages" aria-label="Pages de Karneto">
          <input hidden ref={markdownInput} type="file" accept=".md,text/markdown" onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            try {
              const { importPage } = await import('./pageFiles')
              await create(undefined, await importPage(file))
            } catch { setError('Import Markdown impossible.') }
          }} />
          <button type="button" className="db-btn" disabled={!canEdit} onClick={() => void flush()}>Enregistrer les pages</button>
          <hr className="app-side-divider" />
          <button type="button" className="db-btn" onClick={() => setView('graph')}>Graphe</button>
          <button type="button" className="db-btn" onClick={() => setView('trash')}>Corbeille</button>
          <button type="button" className="db-btn" onClick={() => setPaletteOpen(true)}>Accès rapide</button>
          {!!tags.length && <label>Tags <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
            <option value="">Tous</option>{tags.map((tag) => <option key={tag}>{tag}</option>)}
          </select></label>}
          {tagFilter && <form onSubmit={(event) => {
            event.preventDefault()
            const next = tagName.trim()
            if (!next) return
            for (const page of live) if (page.tags?.includes(tagFilter)) {
              update({ ...page, tags: [...new Set(page.tags.map((tag) => tag === tagFilter ? next : tag))] })
            }
            setTagFilter(next)
            setTagName('')
          }}>
            <input aria-label="Nouveau nom du tag" value={tagName} onChange={(event) => setTagName(event.target.value)}/>
            <button type="submit" className="db-btn">Renommer le tag partout</button>
          </form>}
          {live.some((page) => page.pinned) && <div><strong>Épingles</strong>{live.filter((page) => page.pinned).map((page) => <button key={page.id} className="db-btn" type="button" onClick={() => void choose(page.id)}>{page.title}</button>)}</div>}
          {!!live.length && <div><strong>Récents</strong>{[...live].sort((a, b) => (b.lastOpened ?? b.updatedAt) - (a.lastOpened ?? a.updatedAt)).slice(0, 4).map((page) =>
            <button key={page.id} className="db-btn" type="button" onClick={() => void choose(page.id)}>{page.title}</button>)}</div>}
          <hr className="app-side-divider" />
          <div className="kn-page-tree" aria-label="Arborescence des pages">
            {pageRows(live, tagFilter ? new Set() : collapsedPages).filter(({ page }) => !tagFilter || page.tags?.includes(tagFilter)).map(({ page, depth }) => {
              const hasChildren = live.some((entry) => entry.parentId === page.id)
              const expanded = !collapsedPages.has(page.id)
              return <div key={page.id} className="kn-tree-row" data-drop-place={dropPage?.id === page.id ? dropPage.place : undefined}
                style={{ paddingInlineStart: Math.min(depth, 7) * 11 }} data-drop-target=""
                onDragOver={(event) => {
                  if (!canEdit || !event.dataTransfer.types.includes('application/x-karneto-page')) return
                  event.preventDefault()
                  const box = event.currentTarget.getBoundingClientRect()
                  const ratio = (event.clientY - box.top) / box.height
                  const place = ratio < .26 ? 'before' : ratio > .74 ? 'after' : 'inside'
                  setDropPage((previous) => previous?.id === page.id && previous.place === place ? previous : { id: page.id, place })
                }}
                onDrop={(event) => {
                  const child = live.find((item) => item.id === event.dataTransfer.getData('application/x-karneto-page'))
                  setDropPage(null)
                  if (!canEdit || !child) return
                  event.preventDefault()
                  event.stopPropagation()
                  placePage(child, page, dropPage?.id === page.id ? dropPage.place : 'inside')
                }}>
                {hasChildren ? <button type="button" className="kn-tree-toggle" aria-expanded={expanded}
                  aria-label={(expanded ? 'Replier ' : 'Déplier ') + page.title} onClick={() => setCollapsedPages((previous) => {
                    const next = new Set(previous)
                    if (next.has(page.id)) next.delete(page.id)
                    else next.add(page.id)
                    return next
                  })}><ChevronRight size={14} aria-hidden /></button> : <span className="kn-tree-spacer" aria-hidden />}
                <button type="button" className="kn-tree-page" aria-current={page.id === current?.id ? 'page' : undefined}
                  draggable={Boolean(canEdit)} onDragEnd={() => setDropPage(null)}
                  onDragStart={(event) => event.dataTransfer.setData('application/x-karneto-page', page.id)}
                  onClick={() => void choose(page.id)}
                  onDoubleClick={() => { setRenamingId(page.id); setRenameValue(page.title) }}
                  title={page.title + ' — double-clic pour renommer'}>
                  {page.icon ? <PageIcon page={page} /> : <FileText size={15} aria-hidden />}
                  {renamingId === page.id ? <input className="kn-tree-rename" autoFocus value={renameValue}
                    aria-label={'Renommer ' + (page.title.trim() || 'Sans titre')}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setRenameValue(event.target.value)}
                    onBlur={() => {
                      const title = renameValue.trim()
                      if (title && title !== page.title) update({ ...page, title })
                      setRenamingId(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') (event.target as HTMLInputElement).blur()
                      if (event.key === 'Escape') setRenamingId(null)
                    }}/> : <span>{page.title.trim() || 'Sans titre'}</span>}
                </button>
                {canEdit && <button type="button" className="kn-tree-add" aria-label={'Ajouter une sous-page à ' + (page.title.trim() || 'Sans titre')}
                  title="Ajouter une sous-page"
                  onClick={() => void create(undefined, undefined, page.id)}>
                  <Plus size={14} aria-hidden />
                </button>}
              </div>
            })}
          </div>
        </nav>
      }
    >
      {error && <div role="alert" className="kn-message">
        {error}
        {!workspace && <button type="button" className="db-btn" onClick={() => { setError(''); setLoadAttempt((n) => n + 1) }}>Réessayer</button>}
      </div>}
      {workspace?.recovery && <section className="kn-message" aria-label="Récupération de l’ancien Karneto">
        <h2>Un espace Karneto v1 est disponible</h2>
        <p>{workspace.recovery.state.pages.length} page(s) détectée(s).</p>
        {workspace.pages.length > 0 && <p>Les pages historiques seront ajoutées à ton espace actuel si leurs identifiants sont distincts.</p>}
        <button type="button" className="db-btn" disabled={busy} onClick={() => void migrate(workspace.recovery!)}>
          {backupReady ? 'J’ai le ZIP de secours, récupérer mes pages' : 'Créer une sauvegarde et récupérer mes pages'}
        </button>
      </section>}
      {templateOpen && <TemplatePicker choose={(template) => void create(template)} close={() => setTemplateOpen(false)}/>}
      {paletteOpen && <CommandPalette commands={paletteCommands} onClose={() => setPaletteOpen(false)} placeholder="Rechercher une page… (Ctrl+K)" title="Accès rapide" />}
      {query && <section className="kn-message" aria-label="Résultats de recherche">
        <p role="status">{matches.length} résultat(s)</p>
        <button type="button" className="db-btn" onClick={() => { setQuery(''); setTarget(null) }}>Fermer la recherche</button>
        {scope === 'page' && <>
          <button type="button" className="db-btn" onClick={() => {
            const index = (matchAt - 1 + matches.length) % Math.max(1, matches.length)
            setMatchAt(index); setTarget(matches[index]?.blockId ?? null)
          }}>Précédent</button>
          <button type="button" className="db-btn" onClick={() => {
            const index = (matchAt + 1) % Math.max(1, matches.length)
            setMatchAt(index); setTarget(matches[index]?.blockId ?? null)
          }}>Suivant</button>
          <label><input type="checkbox" checked={caseSensitive} onChange={(event) => setCaseSensitive(event.target.checked)}/> Respecter la casse</label>
          <label><input type="checkbox" checked={wholeWord} onChange={(event) => setWholeWord(event.target.checked)}/> Mot entier</label>
          <label>Remplacer par <input value={replacement} onChange={(event) => setReplacement(event.target.value)}/></label>
          <button type="button" className="db-btn" onClick={() => replaceMatches(false)}>Remplacer</button>
          <button type="button" className="db-btn" onClick={() => replaceMatches(true)}>Tout remplacer</button>
        </>}
        {matches.map(({ page, blockId, snippet }) => <button type="button" className="db-btn" key={page.id + (blockId ?? '')}
          onClick={() => void choose(page.id, blockId)}>{page.title} · {snippet}</button>)}
      </section>}
      {lastTrashed.length > 0 && <p role="status">Pages mises à la corbeille. <button className="db-btn" type="button" onClick={() => restorePages(lastTrashed)}>Annuler</button></p>}
      {view === 'trash' && <section className="kn-page"><h1>Corbeille</h1>
        {workspace?.pages.filter((page) => page.deletedAt).map((page) => <p key={page.id}>{page.title} <button type="button" className="db-btn"
          onClick={() => restorePages([page.id, ...descendantsOf(workspace.pages, page.id).map((item) => item.id)])}>Restaurer</button>{' '}
          <button type="button" className="db-btn" onClick={async () => {
            if (permanent !== page.id) return setPermanent(page.id)
            if (!(await flush())) return
            try {
              const { removePage } = await import('./store')
              await removePage(page.id)
              setWorkspace(await openWorkspace())
              setPermanent(null)
            } catch { setError('Suppression impossible.') }
          }}>{permanent === page.id ? 'Confirmer la suppression' : 'Supprimer définitivement'}</button>
        </p>)}
      </section>}
      {view === 'today' && <section className="kn-page"><h1>Aujourd’hui</h1>
        <button className="db-btn" type="button" onClick={() => void setHome('today')}>Définir comme accueil</button>
        {reminderPermission === 'default' && <button className="db-btn" type="button" onClick={requestReminders}>Activer les rappels locaux</button>}
        <h2>Échéances et retards</h2>
        {due.length ? due.map(({ page, block, at }) => <p key={block.id}>
          <label><input type="checkbox" checked={false} onChange={() => update({ ...page, blocks: patchTree(page.blocks, block.id, { done: true }) })}/> {plainText(block.text) || 'Tâche'}</label>{' '}
          <button type="button" className="db-btn" onClick={() => void choose(page.id, block.id)}>{page.title} · {new Date(at).toLocaleDateString('fr-FR')}</button>
        </p>) : <p>Aucune échéance à venir.</p>}
        <h2>Pages récemment modifiées</h2>
        {[...live].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4).map((page) => <button key={page.id} className="db-btn" type="button" onClick={() => void choose(page.id)}>{page.title}</button>)}
      </section>}
      {view === 'graph' && graph && <section className="kn-page"><h1>Graphe des pages</h1>
        <Suspense fallback={<p role="status">Chargement…</p>}>
          <GraphView {...graph} label="Graphe des pages de Karneto" empty="Aucune page" openLabel={(title) => `Ouvrir la page ${title}`} onOpen={(id) => void choose(id)}/>
        </Suspense>
      </section>}
      {view === 'dashboard' && current && graph && <section className="kn-page">
        <h1>Tableau de bord · {current.title}</h1>
        <h2>Liens entrants et sortants</h2>
        {graph.edges.filter((edge) => edge.from === current.id || edge.to === current.id).map((edge) => {
          const id = edge.from === current.id ? edge.to : edge.from
          return <button key={edge.from + edge.to} type="button" className="db-btn" onClick={() => void choose(id)}>
            {edge.from === current.id ? 'Vers' : 'Depuis'} {live.find((page) => page.id === id)?.title}
          </button>
        })}
        <button type="button" className="db-btn" onClick={() => setView('page')}>Revenir à l’édition</button>
      </section>}
      {current && !busy && view === 'page' && <article className={`kn-page${current.fullWidth ? ' kn-wide' : ''}`} key={current.id}>
        <nav className="kn-crumbs" aria-label="Fil d’Ariane">
          <div className="kn-crumbs-nav">
            <button className="kn-crumb-btn" type="button" aria-label="Page précédente" disabled={position <= 0} onClick={() => void choose(visited[position - 1], null, position - 1)}>‹</button>
            <button className="kn-crumb-btn" type="button" aria-label="Page suivante" disabled={position >= visited.length - 1} onClick={() => void choose(visited[position + 1], null, position + 1)}>›</button>
          </div>
          <ol className="kn-crumbs-list">
            {breadcrumbOf(live, current).map((page, i, all) => <li key={page.id}>
              {i < all.length - 1
                ? <button type="button" className="kn-crumb" onClick={() => void choose(page.id)}>{page.title.trim() || 'Sans titre'}</button>
                : <span className="kn-crumb-current" aria-current="page">{page.title.trim() || 'Sans titre'}</span>}
            </li>)}
          </ol>
          <div className="kn-crumbs-right">
            <button type="button" className="kn-crumb-btn" aria-label="Options de la page" aria-haspopup="menu"
              aria-expanded={pageMenuOpen} onClick={() => setPageMenuOpen(!pageMenuOpen)}>
              <MoreHorizontal size={18} aria-hidden />
            </button>
            {pageMenuOpen && <div className="kn-page-menu" role="menu" aria-label="Options de la page" data-pop="karneto-page-menu">
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { setFocus(!focus); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>{focus ? '◱' : '◰'}</span>
                <span className="kn-menu-txt"><strong>{focus ? 'Quitter le mode Focus' : 'Mode Focus'}</strong><small>Masquer la barre latérale et la barre de commandes</small></span>
              </button>
              <button type="button" role="menuitem" className="kn-menu-item" aria-pressed={Boolean(current.fullWidth)} onClick={() => update({ ...current, fullWidth: !current.fullWidth })}>
                <span className="kn-menu-ic" aria-hidden>⬜</span>
                <span className="kn-menu-txt"><strong>{current.fullWidth ? 'Retirer la pleine largeur' : 'Pleine largeur'}</strong><small>La page occupe toute la largeur</small></span>
              </button>
              <button type="button" role="menuitem" className="kn-menu-item" aria-pressed={Boolean(current.pinned)} onClick={() => update({ ...current, pinned: !current.pinned })}>
                <span className="kn-menu-ic" aria-hidden>📌</span>
                <span className="kn-menu-txt"><strong>{current.pinned ? 'Retirer des épinglés' : 'Épingler'}</strong><small>La page apparaît en haut de la barre latérale</small></span>
              </button>
              <div className="kn-page-menu-sep" role="separator" />
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { void historyStep('undo'); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>↶</span>
                <span className="kn-menu-txt"><strong>Annuler</strong><small>Dernière action sur la page</small></span>
              </button>
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { void historyStep('redo'); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>↷</span>
                <span className="kn-menu-txt"><strong>Rétablir</strong><small>Action annulée</small></span>
              </button>
              <div className="kn-page-menu-sep" role="separator" />
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { setView('dashboard'); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>▦</span>
                <span className="kn-menu-txt"><strong>Tableau de bord</strong><small>Vue d’ensemble de l’espace</small></span>
              </button>
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { void create(undefined, undefined, current.id); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>＋</span>
                <span className="kn-menu-txt"><strong>Nouvelle sous-page</strong><small>Créer une page enfant</small></span>
              </button>
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { void create(undefined, {
                ...current, id: newPage().id, title: `${current.title} (copie)`, blocks: cloneBlocks(current.blocks), updatedAt: Date.now()
              }); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>⧉</span>
                <span className="kn-menu-txt"><strong>Dupliquer la page</strong><small>Copie avec tout son contenu</small></span>
              </button>
              <button type="button" role="menuitem" className="kn-menu-item" onClick={() => { void setHome(current.id); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>⌂</span>
                <span className="kn-menu-txt"><strong>Définir comme accueil</strong><small>Ouvre cette page à l’arrivée dans Karneto</small></span>
              </button>
              <label className="kn-page-menu-field">Page parente
                <select value={current.parentId ?? ''} onChange={(event) => movePage(current, event.target.value || null)}>
                  <option value="">Racine</option>{live.filter((page) => page.id !== current.id && !descendantsOf(live, current.id).some((child) => child.id === page.id)).map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
                </select>
              </label>
              <label className="kn-page-menu-field">Tags
                <input key={current.id + (current.tags ?? []).join(',')} defaultValue={(current.tags ?? []).join(', ')} onBlur={(event) =>
                  update({ ...current, tags: [...new Set(event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean))] })}/>
              </label>
              <button type="button" role="menuitem" className="kn-menu-item" onClick={async () => {
                if (await flush()) setVersionRows(await listVersions(current.id))
                setPageMenuOpen(false)
              }}>
                <span className="kn-menu-ic" aria-hidden>🕘</span>
                <span className="kn-menu-txt"><strong>Historique des versions</strong><small>Restaurer un état antérieur</small></span>
              </button>
              <div className="kn-page-menu-sep" role="separator" />
              <button type="button" role="menuitem" className="kn-menu-item danger" onClick={() => { trashPage(current); setPageMenuOpen(false) }}>
                <span className="kn-menu-ic" aria-hidden>🗑</span>
                <span className="kn-menu-txt"><strong>Mettre à la corbeille</strong><small>Restaurable depuis la corbeille</small></span>
              </button>
            </div>}
          </div>
        </nav>
        {versionRows && <section aria-label="Historique des versions" className="kn-message">
          <h2>Versions de page</h2>
          {!versionRows.length && <p>Aucune version pour l’instant.</p>}
          {versionRows.map((version) => <button type="button" className="db-btn" key={version.id} onClick={() => setConfirmVersion(version)}>
            {new Date(version.at).toLocaleString('fr-FR')}{version.recovery ? ' · Avant restauration' : ''}
          </button>)}
          {confirmVersion && <>
            <ul>{flattenBlocks(confirmVersion.page.blocks).filter((block) => !flattenBlocks(current.blocks).some((item) => item.id === block.id)).map((block) => <li key={block.id}>+ {plainText(block.text) || block.type}</li>)}
            {flattenBlocks(current.blocks).filter((block) => !flattenBlocks(confirmVersion.page.blocks).some((item) => item.id === block.id)).map((block) => <li key={block.id}>− {plainText(block.text) || block.type}</li>)}</ul>
            <button type="button" className="db-btn" onClick={async () => {
              if (!(await flush())) return
              try {
                const page = await restoreVersion(confirmVersion)
                setWorkspace((previous) => previous && { ...previous, pages: previous.pages.map((item) => item.id === page.id ? page : item) })
                setVersionRows(await listVersions(page.id))
                setConfirmVersion(null)
              } catch { setError('La version n’a pas pu être restaurée.') }
            }}>Restaurer cette version</button>
          </>}
          <button type="button" className="db-btn" onClick={() => { setVersionRows(null); setConfirmVersion(null) }}>Fermer l’historique</button>
        </section>}
        <div className="kn-cover-wrap">
          <PageCover cover={current.cover}/>
        </div>
        <div className="kn-page-head">
          <div className="kn-page-icon-slot">
            <button type="button" className={`kn-page-icon-btn${current.icon ? '' : ' empty'}`}
              aria-label={current.icon ? 'Modifier l’icône de la page' : 'Ajouter une icône à la page'}
              aria-haspopup="dialog"
              onClick={() => { setCoverPickerOpen(false); setIconPickerOpen(true) }}>
              {current.icon ? <PageIcon page={current} size={64}/> : <SmilePlus size={40} aria-hidden />}
            </button>
            {iconPickerOpen && <PageIconPicker page={current} close={() => setIconPickerOpen(false)} apply={(patch) => {
              const page = workspaceRef.current?.pages.find((entry) => entry.id === current.id)
              if (page) update({ ...page, ...patch })
            }}/>}
          </div>
          <div className="kn-page-head-tools">
            {!current.icon && <button type="button" className="kn-ghost-btn" onClick={() => setIconPickerOpen(true)}>
              <SmilePlus size={14} aria-hidden /> Icône
            </button>}
            {!current.cover && <button type="button" className="kn-ghost-btn" onClick={() => setCoverPickerOpen(true)}>
              <ImageIcon size={14} aria-hidden /> Couverture
            </button>}
            {current.cover && <button type="button" className="kn-ghost-btn" aria-haspopup="dialog"
              onClick={() => { setIconPickerOpen(false); setCoverPickerOpen(true) }}>
              <ImageIcon size={14} aria-hidden /> Changer la couverture
            </button>}
            {coverPickerOpen && <CoverPicker page={current} fail={setError} close={() => setCoverPickerOpen(false)} apply={(patch) => {
              const page = workspaceRef.current?.pages.find((entry) => entry.id === current.id)
              if (page) update({ ...page, ...patch })
            }}/>}
          </div>
          <input className="kn-title" aria-label="Titre de la page" value={current.title} onChange={(event) => update({ ...current, title: event.target.value })} />
        </div>
        <BlockList blocks={current.blocks} pages={live} activeBlock={target} open={(id) => void choose(id)}
          change={(blocks) => update({ ...current, blocks })}
          onPatch={(id, patch: Partial<Block>) => {
            const page = workspaceRef.current?.pages.find((entry) => entry.id === current.id)
            if (page) update({ ...page, blocks: patchTree(page.blocks, id, patch) })
          }}/>
        <p className="kn-status">{(() => {
          const text = flattenBlocks(current.blocks).map((block) => plainText(block.text)).join(' ').trim()
          const tasks = flattenBlocks(current.blocks).filter((block) => block.type === 'todo')
          return `${text ? text.split(/\s+/).length : 0} mots · ${text.length} caractères · ${tasks.filter((task) => task.done).length}/${tasks.length} tâches`
        })()}</p>
        <p role="status" className="kn-status">
          {status === 'saving' ? 'Enregistrement…' : status === 'error' ? 'Échec de l’enregistrement' : savedAt ? `Sauvegardé à ${new Date(savedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </p>
        {status === 'error' && <button type="button" className="db-btn" onClick={() => void flush()}>Réessayer</button>}
      </article>}
      {!current && canEdit && view === 'page' && <div className="kn-page">
        <h1>Karneto</h1>
        <p>Crée une page pour commencer à écrire.</p>
        <button type="button" className="db-btn" onClick={() => void create()}>Créer une page</button>
      </div>}
    </AppShell>
  )
}
