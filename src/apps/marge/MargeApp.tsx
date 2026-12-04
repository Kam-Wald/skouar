import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import '../../styles/07-marge.css'
import { useSearchParams } from 'react-router-dom'
import { PDFDocument } from 'pdf-lib'
import AppShell from '../../shared/AppShell'
import CompareView from './CompareView'
import DocPages from './DocPages'
import DocWorkspace from './DocWorkspace'
import FolderBar from './FolderBar'
import LibraryView from './LibraryView'
import PagesManager from './PagesManager'
import type { PageOpResult } from './pages'
import { loadDoc } from './pdf'
import { useDocViewer } from './viewer'
import { ab, filterDocs, sortDocs, type SortMode } from './logic'
import { type AppCommands, type CmdSearchScope, dispatchCmd } from '../../shared/cmdbar'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { TOOLS } from './annot'
import {
  addDoc,
  addFolder,
  deleteDoc,
  deleteFolderCascade,
  duplicateDoc,
  listAnnots,
  listDocs,
  listFolders,
  listPageNotes,
  replaceDocData,
  restoreDoc,
  setDocFolder,
  uid,
  updateDoc,
  type MargeDoc,
  type MargeFolder
} from './store'

const BASE = import.meta.env.BASE_URL

type Toast = { key: number; msg: string; action?: () => void }
type FolderSel = 'all' | 'none' | string

export default function MargeApp() {
  const [docs, setDocs] = useState<MargeDoc[]>([])
  const [folders, setFolders] = useState<MargeFolder[]>([])
  const [mergeSel, setMergeSel] = useState<string[]>([])
  const [toast, setToast] = useState<Toast | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [dragDocId, setDragDocId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortMode>('date')
  const [folderSel, setFolderSel] = useState<FolderSel>('all')
  const [view, setView] = useState<'lib' | 'view' | 'cmp'>('lib')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [cur, setCur] = useState<MargeDoc | null>(null)
  const [cmp, setCmp] = useState<[MargeDoc, MargeDoc] | null>(null)
  const [pagesMgr, setPagesMgr] = useState<MargeDoc | null>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const v = useDocViewer(view === 'view' ? cur : null, { noFind: true })
  const fileRef = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const docParam = params.get('doc')
  const handledDocParamRef = useRef<string | null>(null)
  const [docsLoaded, setDocsLoaded] = useState(false)

  const openFile = (d: MargeDoc): void => {
    setCur(d)
    setView('view')
  }

  const closeFile = (): void => {
    setView('lib')
    setCur(null)
    setParams({}, { replace: true })
  }

  // Lien profond du lanceur (?doc=<id>) : ouvre le PDF à sa dernière page enregistrée
  // (le viewer restaure doc.lastPage) ; si le document n'existe plus, retour bibliothèque + message.
  useEffect(() => {
    if (!docParam || !docsLoaded || handledDocParamRef.current === docParam) return
    handledDocParamRef.current = docParam
    const d = docs.find((x) => x.id === docParam)
    if (d) {
      openFile(d)
    } else {
      setToast({ key: Date.now(), msg: 'Ce PDF n’existe plus (supprimé depuis le lanceur ?) — bibliothèque affichée 📚' })
      setParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docParam, docs, docsLoaded])

  useEffect(() => {
    void listDocs().then((d) => {
      setDocs(d)
      setDocsLoaded(true)
    })
    void listFolders().then(setFolders)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5200)
    return () => clearTimeout(t)
  }, [toast])

  const refresh = (): Promise<void> =>
    Promise.all([listDocs(), listFolders()]).then(([d, f]) => {
      setDocs(d)
      setFolders(f)
      return undefined
    })

  const visibleDocs = useMemo(() => {
    let l = filterDocs(docs, query)
    if (folderSel === 'none') l = l.filter((d) => !d.folderId)
    else if (folderSel !== 'all') l = l.filter((d) => d.folderId === folderSel)
    return sortDocs(l, sort)
  }, [docs, query, sort, folderSel])

  const importFiles = async (list: File[]): Promise<void> => {
    let n = 0
    for (const f of list) {
      if (!f.name.toLowerCase().endsWith('.pdf') && !f.type.includes('pdf')) continue
      const buf = await f.arrayBuffer()
      const d = await loadDoc(buf)
      const pages = d.numPages
      await d.destroy()
      await addDoc({
        id: uid(),
        title: f.name.replace(/\.pdf$/i, ''),
        data: new Blob([buf], { type: 'application/pdf' }),
        pages,
        updatedAt: Date.now(),
        ...(folderSel !== 'all' && folderSel !== 'none' ? { folderId: folderSel } : {})
      })
      n++
    }
    if (n) {
      await refresh()
      setToast({ key: Date.now(), msg: `${n} PDF importé${n > 1 ? 's' : ''} 📥` })
    }
  }

  const mergeSelected = async (): Promise<void> => {
    const sel = mergeSel.map((id) => docs.find((d) => d.id === id)).filter((d): d is MargeDoc => !!d)
    if (sel.length < 2) return
    const out = await PDFDocument.create()
    let total = 0
    for (const d of sel) {
      const src = await PDFDocument.load(new Uint8Array(await d.data.arrayBuffer()))
      const copied = await out.copyPages(src, src.getPageIndices())
      copied.forEach((p) => out.addPage(p))
      total += copied.length
    }
    const bytes = await out.save()
    await addDoc({
      id: uid(),
      title: `fusion-${sel.length}-pdf`,
      data: new Blob([ab(bytes)], { type: 'application/pdf' }),
      pages: total,
      updatedAt: Date.now()
    })
    await refresh()
    setMergeSel([])
    setToast({ key: Date.now(), msg: `Fusion de ${sel.length} PDF (${total} pages) 📚` })
  }

  const removeDoc = async (d: MargeDoc): Promise<void> => {
    const snap = { doc: d, annots: await listAnnots(d.id), notes: await listPageNotes(d.id) }
    await deleteDoc(d.id)
    await refresh()
    setMergeSel((s) => s.filter((id) => id !== d.id))
    setToast({
      key: Date.now(),
      msg: 'Document supprimé',
      action: () => {
        void restoreDoc(snap.doc, snap.annots, snap.notes).then(() => refresh())
      }
    })
  }

  const saveForm = async (bytes: Uint8Array): Promise<void> => {
    if (!cur) return
    const blob = new Blob([ab(bytes)], { type: 'application/pdf' })
    const snap = { doc: cur, annots: await listAnnots(cur.id), notes: await listPageNotes(cur.id) }
    await replaceDocData(cur.id, blob)
    setCur({ ...cur, data: blob, updatedAt: Date.now() })
    await refresh()
    const id = cur.id
    setToast({
      key: Date.now(),
      msg: 'Formulaire enregistré dans le PDF ✍️',
      action: () => {
        void restoreDoc(snap.doc, snap.annots, snap.notes).then(async () => {
          await refresh()
          const back = (await listDocs()).find((d) => d.id === id)
          if (back) setCur(back)
        })
      }
    })
  }

  const openCompare = (): void => {
    const pair = mergeSel.map((id) => docs.find((d) => d.id === id)).filter((d): d is MargeDoc => !!d)
    if (pair.length !== 2) return
    setCmp([pair[0], pair[1]])
    setView('cmp')
    setMergeSel([])
  }

  const closeCompare = (): void => {
    setCmp(null)
    setView('lib')
  }

  const onPagesCreated = async (title: string, res: PageOpResult, src: MargeDoc): Promise<void> => {
    const nd: MargeDoc = {
      id: uid(),
      title,
      data: new Blob([ab(res.bytes)], { type: 'application/pdf' }),
      pages: res.pages,
      updatedAt: Date.now(),
      folderId: src.folderId
    }
    await addDoc(nd)
    await refresh()
    setPagesMgr(null)
    const nid = nd.id
    setToast({
      key: Date.now(),
      msg: `« ${title} » créé (${res.pages} pages) — l'original est intact`,
      action: () => {
        void deleteDoc(nid).then(() => refresh())
      }
    })
  }

  const createFolder = async (name: string, icon: string, color: string): Promise<void> => {
    await addFolder({ id: uid(), name, icon, color, at: Date.now() })
    await refresh()
    setToast({ key: Date.now(), msg: `Dossier « ${name} » créé 📁` })
  }

  const removeFolder = async (id: string): Promise<void> => {
    const f = folders.find((x) => x.id === id)
    await deleteFolderCascade(id)
    await refresh()
    if (folderSel === id) setFolderSel('all')
    setToast({ key: Date.now(), msg: `Dossier « ${f?.name ?? ''} » supprimé — documents conservés, sans dossier` })
  }

  const dropDoc = async (folderId: string | null): Promise<void> => {
    if (!dragDocId) return
    await setDocFolder(dragDocId, folderId)
    setDragDocId(null)
    await refresh()
    const f = folders.find((x) => x.id === folderId)
    setToast({ key: Date.now(), msg: `Déplacé dans « ${f?.name ?? 'Sans dossier'} »` })
  }

  const duplicate = async (d: MargeDoc): Promise<void> => {
    await duplicateDoc(d)
    await refresh()
    setToast({ key: Date.now(), msg: `« ${d.title} » dupliqué ⧉` })
  }

  const onDrop = (e: ReactDragEvent): void => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer?.files?.length) void importFiles(Array.from(e.dataTransfer.files))
  }

  const commands: AppCommands = (() => {
    const search: CmdSearchScope[] = []
    if (view === 'view' && cur) {
      const t = cur.title
      search.push(
        { id: 'doc', label: `Dans ce PDF « ${t} » (texte)`, placeholder: 'Rechercher dans le PDF…', run: (q) => { v.setSearchFilter('doc'); v.setSearchQ(q); v.setSearchOpen(true) } },
        { id: 'annots', label: `Dans mes annotations de « ${t} »`, placeholder: 'Rechercher dans mes annotations…', run: (q) => { v.setSearchFilter('annots'); v.setSearchQ(q); v.setSearchOpen(true) } },
        { id: 'all', label: `Dans ce PDF + annotations « ${t} »`, placeholder: 'Rechercher dans le PDF et les annotations…', run: (q) => { v.setSearchFilter('all'); v.setSearchQ(q); v.setSearchOpen(true) } }
      )
    } else if (view === 'lib') {
      search.push({ id: 'lib', label: 'Dans la bibliothèque (noms des PDF)', placeholder: 'Rechercher un document…', run: (q) => setQuery(q) })
    }
    return {
      search,
      help: [
        {
          title: 'Lecteur PDF',
          items: [
            { keys: 'Ctrl+F', label: 'rechercher dans le PDF / mes annotations' },
            { keys: '← → ↑ ↓, PgPréc/PgSuiv', label: 'changer de page' },
            { keys: 'Home / Fin', label: 'première / dernière page' },
            { keys: '+ / −', label: 'zoom' },
            { keys: 'Ctrl+Z / Ctrl+Y', label: 'annuler / rétablir une annotation' },
            { keys: 'Entrée (recherche ouverte)', label: 'occurrence suivante (Maj+Entrée : précédente)' },
            { keys: 'Échap', label: 'fermer la recherche / quitter la présentation' }
          ]
        },
        {
          title: 'Annotations',
          items: [
            { keys: 'touche de l’outil', label: 'sélectionner l’outil d’annotation (palette du PDF)' },
            { keys: 'clic sur la page', label: 'poser l’annotation avec l’outil actif' }
          ]
        }
      ]
    }
  })()

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'lib', label: 'Retour à la bibliothèque', icon: '🏠', keywords: 'accueil accueil documents liste', run: () => { if (view === 'cmp') closeCompare(); else closeFile() } },
      { id: 'import', label: 'Importer des PDF', icon: '📥', keywords: 'ajouter ouvrir fichier', run: () => fileRef.current?.click() }
    ]
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    if (view === 'view' && cur) {
      cmds.push(
        { id: 'pg-prev', label: 'Page précédente', icon: '‹', run: () => v.gotoPage(v.page - 1) },
        { id: 'pg-next', label: 'Page suivante', icon: '›', run: () => v.gotoPage(v.page + 1) },
        { id: 'zoom-in', label: 'Zoom avant', icon: '🔍+', run: () => v.zoomTo(v.scale * 1.2) },
        { id: 'zoom-out', label: 'Zoom arrière', icon: '🔍−', run: () => v.zoomTo(v.scale / 1.2) },
        { id: 'fit', label: 'Ajuster à la largeur', icon: '↔', run: () => { if (mainRef.current) v.fitWidth(mainRef.current.clientWidth) } },
        { id: 'twopages', label: 'Afficher deux pages côte à côte', icon: '▦', run: () => v.toggleTwoPages() },
        { id: 'rot-l', label: 'Pivoter à gauche', icon: '⟲', run: () => v.rotate(270) },
        { id: 'rot-r', label: 'Pivoter à droite', icon: '⟳', run: () => v.rotate(90) },
        { id: 'night', label: 'Inverser les couleurs (mode nuit)', icon: '🌙', run: () => v.toggleNight() },
        { id: 'present', label: 'Mode présentation (plein écran)', icon: '⛶', run: () => v.setPresent(true) },
        { id: 'undo', label: 'Annuler la dernière annotation', icon: '↶', hint: 'Ctrl+Z', run: () => void v.undo() },
        { id: 'redo', label: 'Rétablir l’annotation', icon: '↷', hint: 'Ctrl+Y', run: () => void v.redo() },
        { id: 'pages', label: 'Organiser les pages (réordonner, extraire…)', icon: '🗂', run: () => setPagesMgr(cur) },
        ...TOOLS.map((t) => ({ id: `tool-${t.id}`, label: `Outil ${t.label}`, icon: t.icon, hint: t.key, keywords: 'annotation marquer', run: () => v.setTool(t.id) })),
        { id: 'exp-png', label: `Exporter la page ${v.page} en PNG`, icon: '⬇', run: () => dispatchCmd('marge', { type: 'export', kind: 'png' }) },
        { id: 'exp-orig', label: 'Télécharger le PDF original', icon: '⬇', run: () => dispatchCmd('marge', { type: 'export', kind: 'original' }) },
        { id: 'exp-flat', label: 'Exporter ce PDF annoté', icon: '⬇', run: () => dispatchCmd('marge', { type: 'export', kind: 'pdf' }) },
        { id: 'exp-json', label: 'Exporter annotations + notes (JSON)', icon: '⬇', run: () => dispatchCmd('marge', { type: 'export', kind: 'json' }) },
        { id: 'exp-reading', label: 'Exporter la fiche de lecture (Markdown)', icon: '⬇', run: () => dispatchCmd('marge', { type: 'export', kind: 'reading' }) }
      )
    }
    return cmds
  })()

  return (
    <AppShell
      appId="marge"
      appName="Marge"
      logo={`${BASE}app-icons/marge.svg`}
      commands={commands}
      className={`marge-app${dragOver ? ' drag-over' : ''}`}
      mainClass="marge-main"
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      sidebarStart={{
        home: { onClick: () => { if (view === 'cmp') closeCompare(); else closeFile() }, current: view === 'lib' },
        import: <button type="button" className="app-sidebar-link" onClick={() => fileRef.current?.click()}>Importer des PDF</button>
      }}
      sidebar={
          <FolderBar
            folders={folders}
            docs={docs}
            folderSel={folderSel}
            dragDocId={dragDocId}
            onSelect={(id) => { if (view === 'cmp') closeCompare(); else if (view === 'view') closeFile(); setFolderSel(id) }}
            onDropDoc={(fid) => void dropDoc(fid)}
            onCreate={(n, i, c) => void createFolder(n, i, c)}
            onDeleteFolder={(id) => void removeFolder(id)}
          />
      }
    >
      {view === 'view' && cur ? (
        <DocWorkspace key={cur.id} doc={cur} v={v} viewportRef={mainRef}
          onSaveForm={(bytes) => void saveForm(bytes)}
          onOpenPages={() => setPagesMgr(cur)}
          onToast={(msg, action) => setToast({ key: Date.now(), msg, action })}>
          <DocPages doc={cur} v={v} mainRef={mainRef} />
        </DocWorkspace>
      ) : view === 'cmp' && cmp ? (
        <CompareView a={cmp[0]} b={cmp[1]} onClose={closeCompare} />
      ) : (
      <LibraryView
        docs={visibleDocs}
        query={query}
        sort={sort}
        onQuery={setQuery}
        onSort={setSort}
        mergeSel={mergeSel}
        onToggleMerge={(id) => setMergeSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
        onImportClick={() => fileRef.current?.click()}
        onMerge={() => void mergeSelected()}
        onRename={(id, title) => {
          void updateDoc(id, { title, updatedAt: Date.now() }).then(() => refresh())
        }}
        onDelete={(d) => void removeDoc(d)}
        onDuplicate={(d) => void duplicate(d)}
        onDragDocStart={setDragDocId}
        onOpen={openFile}
        onCompare={openCompare}
      />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          void importFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      {pagesMgr && (
        <PagesManager doc={pagesMgr} docs={docs} onClose={() => setPagesMgr(null)} onCreated={(t, r, s) => void onPagesCreated(t, r, s)} />
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Marge" />}
      {toast && (
        <div className="toast" key={toast.key}>
          <span>{toast.msg}</span>
          {toast.action && (
            <button
              onClick={() => {
                setToast(null)
                toast.action?.()
              }}
            >
              Annuler
            </button>
          )}
        </div>
      )}
    </AppShell>
  )
}
