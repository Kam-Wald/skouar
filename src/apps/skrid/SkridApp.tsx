import { useCallback, useEffect, useRef, useState } from 'react'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { SidebarResizer, useSidebarWidth } from '../../shared/useSidebarWidth'
import { notify } from '../../shared/notify'
import { todayKey } from './extra'
import { createDoc, docIcon, loadSkrid, loadSkridHistory, orderedDocs, saveSkrid, saveSkridHistory, type SkridDoc, type SkridState } from './store'
import DocumentView from './views/DocumentView'
import EccrivainView from './views/EcrivainView'
import StatsView from './views/StatsView'

type View = 'doc' | 'ecrivain' | 'stats'

const VIEWS: { id: View; label: string; icon: string; stub: string }[] = [
  { id: 'doc', label: 'Document', icon: '📄', stub: '' },
  { id: 'ecrivain', label: 'Écrivain', icon: '🖋️', stub: '' },
  { id: 'stats', label: 'Stats', icon: '📊', stub: '' }
]

export default function SkridApp(): JSX.Element {
  const [st, setSt] = useState<SkridState | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [view, setView] = useState<View>('doc')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const { sideW, setSideW } = useSidebarWidth(240)
  const pastRef = useRef<SkridState[]>([])
  const futureRef = useRef<SkridState[]>([])
  const prevRef = useRef<SkridState | null>(null)
  const lastPush = useRef(0)
  const stRef = useRef<SkridState | null>(null)
  stRef.current = st

  useEffect(() => {
    void loadSkrid().then((s) => {
      setSt(s)
      setTitleDraft(s.bookTitle)
    })
    void loadSkridHistory().then((h) => {
      pastRef.current = h.past
      futureRef.current = h.future
    })
  }, [])

  useEffect(() => {
    if (!st) return
    const t = setTimeout(() => {
      void saveSkrid(st).then(() => setSavedAt(Date.now()))
    }, 200)
    return () => clearTimeout(t)
  }, [st])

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
      const n = s.docs.filter((d) => !d.kind && /^Page \d+$/.test(d.title)).length + 1
      const d = createDoc(`Page ${n}`)
      d.content = '<p></p>'
      return { ...s, docs: [...s.docs, d], currentId: d.id }
    })
    notify('Nouvelle page créée 📄')
  }, [])

  const openDoc = useCallback((id: string) => {
    setSt((s) => (s ? { ...s, currentId: id } : s))
    setView('doc')
  }, [])

  const renameBook = useCallback(() => {
    setSt((s) => {
      if (!s) return s
      const t = titleDraft.trim()
      if (!t || t === s.bookTitle) {
        setTitleDraft(s.bookTitle)
        return s
      }
      notify('Livre renommé')
      return { ...s, bookTitle: t }
    })
  }, [titleDraft])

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
  const current = st.docs.find((d) => d.id === st.currentId) ?? docs[0] ?? null
  const activeView = VIEWS.find((v) => v.id === view) ?? VIEWS[0]

  const sidebar = (
    <div className="skrid-side" style={{ width: sideW }}>
      <div className="skrid-side-head">
        <input
          className="skrid-book-title"
          aria-label="Titre du livre"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={renameBook}
          onKeyDown={(e) => {
            if (e.key === 'Enter') renameBook()
          }}
        />
        <button type="button" className="skrid-new-page" aria-label="Nouvelle page" onClick={addPage}>
          ＋ Nouvelle page
        </button>
        <nav className="skrid-views" aria-label="Vues de Skrid">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`skrid-view-btn${view === v.id ? ' active' : ''}`}
              aria-label={`Vue ${v.label}`}
              aria-current={view === v.id ? 'page' : undefined}
              onClick={() => setView(v.id)}
            >
              <span aria-hidden>{v.icon}</span> {v.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="skrid-page-list" role="list" aria-label="Pages du livre">
        {docs.map((d) => (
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
        {docs.length === 0 && <p className="skrid-hint">Aucune page — crée-en une avec le bouton du haut.</p>}
      </div>
      <SidebarResizer sideW={sideW} onChange={setSideW} />
    </div>
  )

  return (
    <AppShell
      appId="skrid"
      appName="Skrid"
      logo={`${import.meta.env.BASE_URL}app-icons/skrid.svg`}
      sidebar={sidebar}
      sidebarClass="skrid-sidebar"
      mainClass="blocs-main skrid-main"
    >
      {view === 'doc' && current ? (
        <DocumentView state={st} current={current} updateDoc={updateDoc} bumpDaily={bumpDaily} undo={undo} redo={redo} savedAt={savedAt} openDoc={openDoc} />
      ) : view === 'ecrivain' ? (
        <EccrivainView state={st} updateDoc={updateDoc} setState={setState} openDoc={openDoc} />
      ) : view === 'stats' ? (
        <StatsView state={st} />
      ) : (
        <div className="skrid-doc-stub">
          <h1 className="skrid-doc-title">
            <span aria-hidden>{activeView.icon}</span> {activeView.label}
          </h1>
          <p className="skrid-hint">{activeView.stub}</p>
        </div>
      )}
    </AppShell>
  )
}
