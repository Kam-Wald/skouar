import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../../styles/11-skrid.css'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { SidebarResizer, useSidebarWidth } from '../../shared/useSidebarWidth'
import { notify } from '../../shared/notify'
import { importFile } from './import'
import { todayKey, wordCount } from './extra'
import {
  createDoc,
  createBook,
  deleteBook,
  docIcon,
  duplicateBook,
  loadBooks,
  loadSkrid,
  loadSkridSafe,
  loadSkridHistory,
  loadVersions,
  orderedDocs,
  pushVersion,
  renameBook,
  restoreBook,
  saveSkridBook,
  saveSkridHistory,
  switchBook,
  type BookMeta,
  type SkridDoc,
  type SkridState
} from './store'
import type { ImportResult } from './import'
import { closeTab, nextAfterClose, openTab, reopenTab, reorderTab, tabsOf, togglePinTab } from './tabs'
import { getMode, useSkridMode } from './mode'
import { exportBookPdf, pdfOptsFromState } from './pdf'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { dispatchCmd, type AppCommands } from '../../shared/cmdbar'
import { SKRID_HELP } from './help'
import DocumentView from './views/DocumentView'
import EccrivainView from './views/EcrivainView'
import StatsView from './views/StatsView'

type View = 'doc' | 'ecrivain' | 'fiches' | 'stats'

export default function SkridApp(): JSX.Element {
  const [st, setSt] = useState<SkridState | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [books, setBooks] = useState<BookMeta[]>([])
  const [bookId, setBookId] = useState<string | null>(null)
  const [confirmDelBook, setConfirmDelBook] = useState(false)
  const [delBookUndo, setDelBookUndo] = useState<{ id: string; title: string; state: SkridState } | null>(null)
  const [dirty, setDirty] = useState<Record<string, boolean>>({})
  const snappedRef = useRef<Map<string, string>>(new Map())
  const verTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const delBookTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const openFileRef = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<View>('doc')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [mode, setModeState] = useSkridMode()
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [readError, setReadError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [saving, setSaving] = useState(false)
  const { sideW, setSideW } = useSidebarWidth(240)
  const pastRef = useRef<SkridState[]>([])
  const futureRef = useRef<SkridState[]>([])
  const prevRef = useRef<SkridState | null>(null)
  const lastPush = useRef(0)
  const stRef = useRef<SkridState | null>(null)
  stRef.current = st
  const bookIdRef = useRef<string | null>(null)
  bookIdRef.current = bookId
  const loadFailedRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingRef = useRef<{ bookId: string; state: SkridState } | null>(null)
  const failedRef = useRef<{ bookId: string; state: SkridState } | null>(null)
  const chainRef = useRef<Map<string, Promise<void>>>(new Map())

  const loadAll = useCallback((): void => {
    void (async () => {
      const b = await loadBooks(getMode())
      setBooks(b.books)
      setBookId(b.currentBookId)
      const { state: s, ok } = await loadSkridSafe()
      loadFailedRef.current = !ok
      setReadError(!ok)
      setSt(s.currentId ? { ...s, tabs: openTab(tabsOf(s.tabs), s.currentId) } : s)
      setTitleDraft(s.bookTitle)
    })()
    void loadSkridHistory().then((h) => {
      pastRef.current = h.past
      futureRef.current = h.future
    })
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  useEffect(() => {
    if (mode === 'doc' && view !== 'doc') setView('doc')
  }, [mode, view])

  const writeBook = useCallback((bid: string, state: SkridState): Promise<void> => {
    const isCurrent = !bid || bid === (bookIdRef.current ?? '')
    const prev = chainRef.current.get(bid) ?? Promise.resolve()
    const p = prev.catch(() => {}).then(() => saveSkridBook(bid || null, state, isCurrent))
    chainRef.current.set(bid, p)
    return p
  }, [])

  const markSaved = useCallback((): void => {
    failedRef.current = null
    setSaveError(false)
    setSavedAt(Date.now())
    setDirty({})
    setSaving(false)
  }, [])

  const markFailed = useCallback((p: { bookId: string; state: SkridState }): void => {
    failedRef.current = p
    setSaveError(true)
    setSaving(false)
  }, [])

  const scheduleSave = useCallback(
    (state: SkridState, bid: string): void => {
      pendingRef.current = { bookId: bid, state }
      setSaving(true)
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null
        const p = pendingRef.current
        pendingRef.current = null
        if (!p) return
        void writeBook(p.bookId, p.state).then(markSaved).catch(() => markFailed(p))
      }, 200)
    },
    [writeBook, markSaved, markFailed]
  )

  const flushSave = useCallback(async (): Promise<void> => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    const p = pendingRef.current
    pendingRef.current = null
    if (p) {
      await writeBook(p.bookId, p.state).then(markSaved).catch(() => markFailed(p))
      return
    }
    const cur = stRef.current
    const bid = bookIdRef.current
    if (cur && bid && !loadFailedRef.current) await writeBook(bid, cur).then(markSaved).catch(() => markFailed({ bookId: bid, state: cur }))
  }, [writeBook, markSaved, markFailed])

  const onRetrySave = useCallback((): void => {
    const p = failedRef.current ?? pendingRef.current ?? (stRef.current && bookIdRef.current ? { bookId: bookIdRef.current, state: stRef.current } : null)
    if (!p) return
    setSaving(true)
    void writeBook(p.bookId, p.state).then(markSaved).catch(() => markFailed(p))
  }, [writeBook, markSaved, markFailed])

  const snapDoc = useCallback((id: string, title: string, content: string): void => {
    void loadVersions(id).then((list) => {
      if (list.length && list[list.length - 1].content === content) {
        snappedRef.current.set(id, content)
        return
      }
      snappedRef.current.set(id, content)
      void pushVersion(id, title, content)
    })
  }, [])

  useEffect(() => {
    if (!st) return
    const cur = st.docs.find((d) => d.id === st.currentId) ?? st.docs[0]
    if (!cur) return
    if (verTimer.current) clearTimeout(verTimer.current)
    const id = cur.id
    const title = cur.title
    const content = cur.content
    verTimer.current = setTimeout(() => snapDoc(id, title, content), 30000)
    return () => {
      if (verTimer.current) clearTimeout(verTimer.current)
    }
  }, [st, snapDoc])

  useEffect(() => {
    if (!st) return
    if (loadFailedRef.current) return
    scheduleSave(st, bookIdRef.current ?? '')
  }, [st, bookId, scheduleSave])

  useEffect(
    () => () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      const p = pendingRef.current
      const cur = stRef.current
      const bid = bookIdRef.current
      if (p) void writeBook(p.bookId, p.state)
      else if (cur && bid && !loadFailedRef.current) void writeBook(bid, cur)
      void saveSkridHistory(pastRef.current, futureRef.current)
    },
    [writeBook]
  )

  useEffect(() => {
    if (!st) return
    const prev = prevRef.current
    prevRef.current = st
    if (!prev) return
    const t = setTimeout(() => {
      const now = Date.now()
      if (now - lastPush.current > 500) {
        pastRef.current.push(prev)
        if (pastRef.current.length > 100) pastRef.current.shift()
        futureRef.current = []
        lastPush.current = now
        void saveSkridHistory(pastRef.current, futureRef.current)
      }
    }, 500)
    return () => clearTimeout(t)
  }, [st])

  const setState = useCallback((fn: (s: SkridState) => SkridState) => setSt((s) => (s ? fn(s) : s)), [])

  const updateDoc = useCallback((id: string, patch: Partial<SkridDoc>) => {
    if ('content' in patch) setDirty((d) => ({ ...d, [id]: true }))
    setSt((s) => (s ? { ...s, docs: s.docs.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: Date.now() } : d)) } : s))
  }, [])

  const bumpDaily = useCallback((added: number) => {
    setSt((s) => {
      if (!s) return s
      const k = todayKey()
      return { ...s, daily: { ...(s.daily ?? {}), [k]: (s.daily?.[k] ?? 0) + added } }
    })
  }, [])

  const undo = useCallback(() => {
    const past = pastRef.current
    const cur = stRef.current
    if (!past.length || !cur) return
    const prev = past[past.length - 1]
    pastRef.current = past.slice(0, -1)
    futureRef.current.push(cur)
    void saveSkridHistory(pastRef.current, futureRef.current)
    setSt(prev)
  }, [])

  const redo = useCallback(() => {
    const future = futureRef.current
    const cur = stRef.current
    if (!future.length || !cur) return
    const next = future[future.length - 1]
    futureRef.current = future.slice(0, -1)
    pastRef.current.push(cur)
    void saveSkridHistory(pastRef.current, futureRef.current)
    setSt(next)
  }, [])

  const addPage = useCallback(() => {
    setSt((s) => {
      if (!s) return s
      const label = mode === 'doc' ? 'Document' : 'Page'
      const numbered = mode === 'doc' ? /^Document \d+$/ : /^Page \d+$/
      const numbers = s.docs.filter((d) => !d.kind && numbered.test(d.title)).map((d) => Number(d.title.split(' ').at(-1)))
      const d = createDoc(`${label} ${Math.max(0, ...numbers) + 1}`)
      d.content = '<p></p>'
      return { ...s, docs: [...s.docs, d], currentId: d.id, tabs: openTab(tabsOf(s.tabs), d.id) }
    })
    notify(mode === 'doc' ? 'Nouveau document créé' : 'Nouvelle page créée 📄')
  }, [mode])

  const addFiche = useCallback(() => {
    const fiche = createDoc('Nouvelle fiche')
    fiche.kind = 'fiche'
    fiche.ficheType = 'perso'
    setSt((state) => state ? { ...state, docs: [...state.docs, fiche], currentId: fiche.id, tabs: openTab(tabsOf(state.tabs), fiche.id) } : state)
    setView('doc')
  }, [])

  const openDoc = useCallback(
    (id: string) => {
      const cur = stRef.current?.docs.find((d) => d.id === stRef.current?.currentId)
      if (cur) snapDoc(cur.id, cur.title, cur.content)
      setSt((s) => (s ? { ...s, currentId: id, tabs: openTab(tabsOf(s.tabs), id) } : s))
      setView('doc')
    },
    [snapDoc]
  )

  const closeTabCb = useCallback((id: string): void => {
    setSt((s) => {
      if (!s) return s
      const t = tabsOf(s.tabs)
      const nextId = nextAfterClose(t, id, s.currentId)
      return { ...s, currentId: s.currentId === id ? nextId : s.currentId, tabs: closeTab(t, id) }
    })
  }, [])

  const pinTabCb = useCallback((id: string): void => {
    setSt((s) => (s ? { ...s, tabs: togglePinTab(tabsOf(s.tabs), id) } : s))
  }, [])

  const reorderTabsCb = useCallback((fromId: string, toId: string): void => {
    setSt((s) => (s ? { ...s, tabs: reorderTab(tabsOf(s.tabs), fromId, toId) } : s))
  }, [])

  const reopenTabCb = useCallback((id: string): void => {
    setSt((s) => (s ? { ...s, currentId: id, tabs: reopenTab(tabsOf(s.tabs), id) } : s))
    setView('doc')
  }, [])

  const renameBookCb = useCallback(() => {
    setSt((s) => {
      if (!s) return s
      const t = titleDraft.trim()
      if (!t || t === s.bookTitle) {
        setTitleDraft(s.bookTitle)
        return s
      }
      if (bookId) void renameBook(bookId, t).then(() => loadBooks().then((b) => { setBooks(b.books); setBookId(b.currentBookId) }))
      notify('Livre renommé')
      return { ...s, bookTitle: t }
    })
  }, [titleDraft, bookId])

  const reloadBooks = useCallback((): void => {
    void loadBooks().then((b) => {
      setBooks(b.books)
      setBookId(b.currentBookId)
    })
  }, [])

  const onSwitchBook = useCallback(
    (id: string): void => {
      if (!id || id === bookId) return
      void (async () => {
        await flushSave()
        const s2 = await switchBook(id)
        if (s2) {
          const cur = stRef.current?.docs.find((d) => d.id === stRef.current?.currentId)
          if (cur) snapDoc(cur.id, cur.title, cur.content)
          setSt(s2)
          setTitleDraft(s2.bookTitle)
          pastRef.current = []
          futureRef.current = []
          void saveSkridHistory([], [])
          reloadBooks()
          notify(`Livre « ${s2.bookTitle} » ouvert`)
        }
      })()
    },
    [bookId, reloadBooks, snapDoc, flushSave]
  )

  const onNewBook = useCallback((): void => {
    const cur = stRef.current?.docs.find((d) => d.id === stRef.current?.currentId)
    if (cur) snapDoc(cur.id, cur.title, cur.content)
    void (async () => {
      await flushSave()
      await createBook('')
      const s2 = await loadSkrid()
      setSt(s2)
      setTitleDraft(s2.bookTitle)
      pastRef.current = []
      futureRef.current = []
      void saveSkridHistory([], [])
      reloadBooks()
      notify('Nouveau livre créé 📖 — page blanche')
    })()
  }, [reloadBooks, snapDoc, flushSave])

  const onDupBook = useCallback((): void => {
    if (!bookId) return
    void (async () => {
      await flushSave()
      await duplicateBook(bookId)
      const s2 = await loadSkrid()
      setSt(s2)
      setTitleDraft(s2.bookTitle)
      pastRef.current = []
      futureRef.current = []
      void saveSkridHistory([], [])
      reloadBooks()
      notify('Livre dupliqué ⧉')
    })()
  }, [bookId, reloadBooks, flushSave])

  const onDelBook = useCallback((): void => {
    if (!bookId) return
    void (async () => {
      await flushSave()
      const removed = await deleteBook(bookId)
      {
      if (removed) {
        setDelBookUndo({ id: bookId, title: removed.bookTitle, state: removed })
        if (delBookTimer.current) clearTimeout(delBookTimer.current)
        delBookTimer.current = setTimeout(() => setDelBookUndo(null), 8000)
      }
      setConfirmDelBook(false)
      void loadSkrid().then((s2) => {
        setSt(s2)
        setTitleDraft(s2.bookTitle)
        pastRef.current = []
        futureRef.current = []
        void saveSkridHistory([], [])
      })
      reloadBooks()
      notify('Livre supprimé 🗑')
      }
    })()
  }, [bookId, reloadBooks, flushSave])

  const onUndoDelBook = useCallback((): void => {
    if (!delBookUndo) return
    void (async () => {
      await flushSave()
      await restoreBook(delBookUndo.id, delBookUndo.state)
      const s2 = await switchBook(delBookUndo.id)
      if (s2) {
        setSt(s2)
        setTitleDraft(s2.bookTitle)
      }
      setDelBookUndo(null)
      if (delBookTimer.current) clearTimeout(delBookTimer.current)
      reloadBooks()
      notify('Livre restauré')
    })()
  }, [delBookUndo, reloadBooks, flushSave])

  const onImport = useCallback((r: ImportResult): void => {
    setSt((s) => {
      if (!s) return s
      const d = createDoc(r.title)
      d.content = r.content
      return { ...s, docs: [...s.docs, d], currentId: d.id }
    })
    setView('doc')
    notify(r.warnings.length ? `Importé 📥 — ${r.warnings.length} élément(s) non converti(s)` : 'Document importé 📥 — nouvelle page créée')
  }, [])

  const duplicateDoc = useCallback((id: string) => {
    setSt((s) => {
      if (!s) return s
      const src = s.docs.find((d) => d.id === id)
      if (!src) return s
      const copy: SkridDoc = { ...src, id: createDoc('x').id, title: `${src.title.trim() || 'Sans titre'} (copie)`, updatedAt: Date.now() }
      const idx = s.docs.findIndex((d) => d.id === id)
      const docs = [...s.docs]
      docs.splice(idx + 1, 0, copy)
      notify('Page dupliquée')
      return { ...s, docs, currentId: copy.id }
    })
  }, [])

  const deleteDoc = useCallback((id: string) => {
    setSt((s) => {
      if (!s) return s
      const next: SkridState = {
        ...s,
        docs: s.docs.filter((d) => d.id !== id && d.parentId !== id),
        currentId: s.currentId === id ? (s.docs.find((d) => d.id !== id)?.id ?? null) : s.currentId
      }
      notify('Page supprimée')
      return next
    })
    setConfirmDel(null)
  }, [])

  if (!st) return <AppSkeleton />

  const docs = orderedDocs(st.docs)
  const textDocs = docs.filter((doc) => doc.kind !== 'fiche' && doc.kind !== 'memo')
  const editableDocs = mode === 'roman' ? docs : textDocs
  const current = editableDocs.find((doc) => doc.id === st.currentId) ?? editableDocs[0] ?? null

  // Commandes réels de la barre commune (lot 4) — les recherches/exports de page
  // sont exécutés dans DocumentView via le bus skouar:cmd:skrid.
  const commands: AppCommands = (() => {
    const cur = current
    const search: AppCommands['search'] =
      view === 'doc' && cur
        ? [
            {
              id: 'page',
              label: `Dans cette page « ${cur.title.trim() || 'Sans titre'} »`,
              placeholder: 'Rechercher dans la page…',
              run: (q) => dispatchCmd('skrid', { type: 'search', scope: 'page', q })
            },
            {
              id: 'book',
              label: mode === 'roman' ? `Dans tout le livre « ${st.bookTitle} »` : 'Dans tous les documents',
              placeholder: mode === 'roman' ? 'Rechercher dans tout le livre…' : 'Rechercher dans les documents…',
              run: (q) => dispatchCmd('skrid', { type: 'search', scope: 'book', q })
            }
          ]
        : []
    const exports: AppCommands['contentExports'] = []
    if (view === 'doc' && cur) {
      const t = cur.title.trim() || 'Sans titre'
      exports.push(
        { id: 'pdf', label: `Exporter la page « ${t} » en PDF`, hint: `fichier ${t}.pdf`, run: () => dispatchCmd('skrid', { type: 'export', kind: 'pdf' }) },
        { id: 'html', label: `Exporter la page « ${t} » en HTML`, hint: `fichier ${t}.html`, run: () => dispatchCmd('skrid', { type: 'export', kind: 'html' }) },
        { id: 'md', label: `Exporter la page « ${t} » en Markdown`, hint: `fichier ${t}.md`, run: () => dispatchCmd('skrid', { type: 'export', kind: 'md' }) },
        { id: 'doc', label: `Exporter la page « ${t} » en .doc (Word)`, hint: `fichier ${t}.doc`, run: () => dispatchCmd('skrid', { type: 'export', kind: 'doc' }) }
      )
    }
    if (mode === 'roman') exports.push({
      id: 'book-pdf',
      label: `Exporter tout le livre « ${st.bookTitle} » en PDF`,
      hint: `fichier ${st.bookTitle || 'livre'}.pdf`,
      run: () => {
        const chapters = orderedDocs(st.docs.filter((d) => !d.kind || d.kind === 'chapter'))
        const total = chapters.reduce((a, d) => a + wordCount(d.content), 0)
        exportBookPdf(st, chapters, total, pdfOptsFromState(st))
        notify('Livre exporté en PDF 📄')
      }
    })
    return {
      search,
      contentExports: exports,
      help: SKRID_HELP
    }
  })()

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'view-doc', label: 'Aller à la vue Document', icon: '📄', hint: 'vue', run: () => setView('doc') },
      { id: 'new-doc', label: mode === 'roman' ? 'Nouvelle page' : 'Nouveau document', icon: '➕', keywords: 'créer ajouter page document', run: () => addPage() },
      { id: 'save', label: mode === 'roman' ? 'Enregistrer le livre' : 'Enregistrer', icon: '💾', run: () => void flushSave() },
      { id: 'import', label: 'Importer un document (.docx, .html…)', icon: '📥', keywords: 'ouvrir fichier', run: () => openFileRef.current?.click() },
      { id: 'mode', label: mode === 'doc' ? 'Passer en mode Roman (fiches, stats)' : 'Passer en mode Document (simple)', icon: '🔀', run: () => mode === 'doc' ? setModeState('roman') : setModeState('doc') }
    ]
    if (mode === 'roman') {
      cmds.push(
        { id: 'view-ecrivain', label: 'Aller à la vue Écrivain', icon: '✒️', run: () => setView('ecrivain') },
        { id: 'view-fiches', label: 'Aller aux fiches et mémos', icon: '🗂️', run: () => setView('fiches') },
        { id: 'view-stats', label: 'Aller aux statistiques', icon: '📊', run: () => setView('stats') },
        { id: 'new-book', label: 'Nouveau livre', icon: '📚', keywords: 'créer', run: () => onNewBook() },
        { id: 'new-fiche', label: 'Créer une fiche', icon: '🃏', keywords: 'nouvelle fiche perso', run: () => addFiche() }
      )
    }
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const e of commands.contentExports ?? []) cmds.push({ id: `exp-${e.id}`, label: e.label, icon: '⬇️', hint: e.hint, run: e.run })
    return cmds
  })()

  const sidebar = (
    <div className="skrid-side" style={{ width: sideW, maxWidth: '100%' }}>
      <button type="button" className="app-sidebar-link" onClick={() => void flushSave()}>{mode === 'roman' ? 'Enregistrer le livre' : 'Enregistrer'}</button>
      <input hidden ref={openFileRef} type="file" accept=".docx,.doc,.html,.htm" onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void importFile(file).then(onImport, () => notify('Impossible d’ouvrir ce fichier.'))
      }} />
      <hr className="app-side-divider" />
      {mode === 'roman' && <div className="skrid-side-head">
        <input
          className="skrid-book-title"
          aria-label="Titre du livre"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={renameBookCb}
          onKeyDown={(e) => {
            if (e.key === 'Enter') renameBookCb()
          }}
        />
        <div className="skrid-book-row">
          <select className="skrid-select skrid-book-sel" aria-label="Livre courant" value={bookId ?? ''} onChange={(e) => onSwitchBook(e.target.value)}>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
          <button type="button" className="skrid-mini" aria-label="Dupliquer le livre" title="Dupliquer le livre" onClick={onDupBook}>
            ⧉
          </button>
          {confirmDelBook ? (
            <>
              <button
                type="button"
                className="skrid-mini danger"
                aria-label="Confirmer la suppression du livre"
                onClick={onDelBook}
              >
                oui
              </button>
              <button type="button" className="skrid-mini" aria-label="Annuler la suppression du livre" onClick={() => setConfirmDelBook(false)}>
                non
              </button>
            </>
          ) : (
            <button type="button" className="skrid-mini" aria-label="Supprimer le livre" title={`Supprimer « ${st?.bookTitle ?? ''} »`} onClick={() => setConfirmDelBook(true)}>
              ✕
            </button>
          )}
        </div>
        <button type="button" className="app-sidebar-link" aria-label="Nouvelle page" onClick={addPage}>
          ＋ Nouvelle page
        </button>
        <nav className="skrid-views" aria-label="Outils du roman">
          <button type="button" className="app-sidebar-link" aria-label="Fiches et mémos" aria-current={view === 'fiches' ? 'page' : undefined}
            onClick={() => setView('fiches')}>Fiches et mémos</button>
          <button type="button" className="app-sidebar-link" aria-label="Créer une fiche" onClick={addFiche}>Créer une fiche</button>
          <button type="button" className="app-sidebar-link" aria-label="Statistiques" aria-current={view === 'stats' ? 'page' : undefined}
            onClick={() => setView('stats')}>Statistiques</button>
        </nav>
      </div>}
      <div className="skrid-page-list" role="list" aria-label={mode === 'roman' ? "Pages du livre" : "Documents"}>
        {textDocs.map((d) => (
          <div key={d.id} className={`skrid-page-row${current?.id === d.id ? ' active' : ''}`} role="listitem">
            <button
              type="button"
              className="skrid-page-btn"
              aria-label={`Ouvrir la page ${d.title}`}
              aria-current={current?.id === d.id ? 'page' : undefined}
              onClick={() => openDoc(d.id)}
            >
              <span aria-hidden>{docIcon(d)}</span>
              <span className="skrid-page-title">{d.title}</span>
            </button>
            <span className="skrid-page-actions">
              <button type="button" className="skrid-mini" aria-label={`Dupliquer la page ${d.title}`} onClick={() => duplicateDoc(d.id)}>
                ⧉
              </button>
              {confirmDel === d.id ? (
                <>
                  <button type="button" className="skrid-mini danger" aria-label={`Confirmer la suppression de ${d.title}`} onClick={() => deleteDoc(d.id)}>
                    oui
                  </button>
                  <button type="button" className="skrid-mini" aria-label="Annuler la suppression" onClick={() => setConfirmDel(null)}>
                    non
                  </button>
                </>
              ) : (
                <button type="button" className="skrid-mini" aria-label={`Supprimer la page ${d.title}`} onClick={() => setConfirmDel(d.id)}>
                  ✕
                </button>
              )}
            </span>
          </div>
        ))}
        {textDocs.length === 0 && <p className="skrid-hint">Aucune page — crée-en une avec le bouton du haut.</p>}
      </div>
      {confirmDelBook && st && (
        <p className="skrid-hint skrid-del-book-hint">
          Supprimer « {st.bookTitle} » ({st.docs.length} page{st.docs.length > 1 ? 's' : ''},{' '}
          {st.docs.filter((d) => d.kind === 'chapter').length} chapitre(s)) ?
        </p>
      )}
      {delBookUndo && (
        <div className="skrid-book-banner" role="status">
          Livre « {delBookUndo.title} » supprimé
          <button type="button" className="skrid-mini" aria-label="Annuler la suppression du livre effectuée" onClick={onUndoDelBook}>
            Annuler
          </button>
        </div>
      )}
      {readError && (
        <div className="skrid-book-banner" role="alert">
          Lecture impossible — aucune donnée écrasée
          <button type="button" className="skrid-mini" aria-label="Réessayer la lecture" onClick={loadAll}>
            Réessayer
          </button>
        </div>
      )}
      {saveError && (
        <div className="skrid-book-banner" role="alert">
          Échec de l'enregistrement — brouillon conservé
          <button type="button" className="skrid-mini" aria-label="Réessayer l'enregistrement" onClick={onRetrySave}>
            Réessayer
          </button>
        </div>
      )}
      <SidebarResizer sideW={sideW} onChange={setSideW} />
    </div>
  )

  return (
    <AppShell
      appId="skrid"
      appName="Skrid"
      logo={`${import.meta.env.BASE_URL}app-icons/skrid.svg`}
      contextTitle={mode === 'roman' ? st.bookTitle : undefined}
      sidebarStart={{
        home: { ariaLabel: 'Accueil', onClick: () => setView(mode === 'roman' ? 'ecrivain' : 'doc'), current: mode === 'roman' ? view === 'ecrivain' : view === 'doc' },
        create: mode === 'roman' ? <button type="button" className="app-sidebar-link" aria-label="Nouveau livre" onClick={onNewBook}>Nouveau livre</button> : <button type="button" className="app-sidebar-link" aria-label="Nouveau document" onClick={addPage}>Nouveau document</button>,
        import: <button type="button" className="app-sidebar-link" onClick={() => openFileRef.current?.click()}>Importer un document</button>
      }}
      sidebar={sidebar}
      sidebarClass="skrid-sidebar"
      mainClass="blocs-main skrid-main"
      commands={commands}
      beforeBackup={flushSave}
    >
      <div className="skrid-mode-toggle" role="group" aria-label="Mode d’utilisation de Skrid">
        <button type="button" className={mode === 'doc' ? 'active' : ''} aria-pressed={mode === 'doc'}
          onClick={() => {
            if (mode === 'doc') return
            setModeState('doc')
            const selected = textDocs.find((doc) => doc.id === st.currentId) ?? textDocs[0]
            if (selected) openDoc(selected.id)
            else setView('doc')
          }} title="Traitement de texte simple">Document</button>
        <button type="button" className={mode === 'roman' ? 'active' : ''} aria-pressed={mode === 'roman'}
          onClick={() => { if (mode !== 'roman') { setModeState('roman'); setView('ecrivain') } }} title="Roman complet (fiches, graphe, stats)">Roman</button>
      </div>
      <div className="skrid-workspace">
        {view === 'doc' && current ? (
          <DocumentView
            cmdSearch={view === 'doc'}
            state={st}
            current={current}
            updateDoc={updateDoc}
            bumpDaily={bumpDaily}
            undo={undo}
            redo={redo}
            savedAt={savedAt}
            saveStatus={saveError ? 'error' : saving ? 'saving' : 'saved'}
            openDoc={openDoc}
            setState={setState}
            onImport={onImport}
            tabs={st.tabs}
            dirty={dirty}
            onCloseTab={closeTabCb}
            onPinTab={mode === 'roman' ? pinTabCb : undefined}
            tabDocs={editableDocs}
            onReorderTabs={reorderTabsCb}
            onReopenTab={reopenTabCb}
          />
        ) : view === 'ecrivain' || view === 'fiches' ? (
          <EccrivainView section={view === 'fiches' ? 'fiches' : 'plan'} state={st} updateDoc={updateDoc} setState={setState} openDoc={openDoc} />
        ) : view === 'stats' ? (
          <StatsView state={st} />
        ) : (
          <div className="skrid-doc-stub">
            <h1 className="skrid-doc-title">Aucun document ouvert</h1>
            <p className="skrid-hint">Ouvre un document depuis la barre latérale ou crée-en un.</p>
          </div>
        )}
      </div>
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Skrid" />}
    </AppShell>
  )
}
