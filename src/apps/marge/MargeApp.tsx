import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import { PDFDocument } from 'pdf-lib'
import AppShell from '../../shared/AppShell'
import CompareView from './CompareView'
import DocPages from './DocPages'
import DocSidebar from './DocSidebar'
import FolderBar from './FolderBar'
import LibraryView from './LibraryView'
import PagesManager from './PagesManager'
import type { PageOpResult } from './pages'
import { loadDoc } from './pdf'
import { useDocViewer } from './viewer'
import { ab, filterDocs, sortDocs, type SortMode } from './logic'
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
  const [cur, setCur] = useState<MargeDoc | null>(null)
  const [cmp, setCmp] = useState<[MargeDoc, MargeDoc] | null>(null)
  const [pagesMgr, setPagesMgr] = useState<MargeDoc | null>(null)
  const mainRef = useRef<HTMLElement>(null)
  const v = useDocViewer(view === 'view' ? cur : null)
  const fileRef = useRef<HTMLInputElement>(null)

  const openFile = (d: MargeDoc): void => {
    setCur(d)
    setView('view')
  }

  const closeFile = (): void => {
    setView('lib')
    setCur(null)
  }

  useEffect(() => {
    void listDocs().then(setDocs)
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

  return (
    <AppShell
      appId="marge"
      appName="Marge"
      logo={`${BASE}app-icons/marge.svg`}
      className={`marge-app${dragOver ? ' drag-over' : ''}`}
      mainClass="marge-main"
      mainRef={mainRef}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      sidebar={
        view === 'view' && cur ? (
          <DocSidebar
            doc={cur}
            v={v}
            onClose={closeFile}
            onSaveForm={(b) => void saveForm(b)}
            onOpenPages={() => cur && setPagesMgr(cur)}
            onToast={(msg, action) => setToast({ key: Date.now(), msg, action })}
          />
        ) : view === 'cmp' ? (
          <div className="marge-side">
            <button className="db-btn marge-side-btn" onClick={closeCompare}>
              ← Bibliothèque
            </button>
          </div>
        ) : (
        <>
          <FolderBar
            folders={folders}
            docs={docs}
            folderSel={folderSel}
            dragDocId={dragDocId}
            onSelect={setFolderSel}
            onDropDoc={(fid) => void dropDoc(fid)}
            onCreate={(n, i, c) => void createFolder(n, i, c)}
            onDeleteFolder={(id) => void removeFolder(id)}
          />
          <div className="marge-side-actions">
            <p className="marge-empty">
              {docs.length} document{docs.length > 1 ? 's' : ''} PDF · {mergeSel.length} sélectionné{mergeSel.length > 1 ? 's' : ''}
            </p>
            <button className="db-btn marge-side-btn" onClick={() => fileRef.current?.click()}>
              ↑ Importer un PDF
            </button>
            <button className="db-btn marge-side-btn" disabled={mergeSel.length < 2} onClick={() => void mergeSelected()}>
              📚 Fusionner la sélection ({mergeSel.length})
            </button>
          </div>
        </>
        )
      }
    >
      {view === 'view' && cur ? (
        <DocPages doc={cur} v={v} mainRef={mainRef} />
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
        onOpenPages={(d) => setPagesMgr(d)}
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
