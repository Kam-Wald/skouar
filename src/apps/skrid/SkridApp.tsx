import { useCallback, useEffect, useState } from 'react'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { SidebarResizer, useSidebarWidth } from '../../shared/useSidebarWidth'
import { notify } from '../../shared/notify'
import { createDoc, docIcon, loadSkrid, orderedDocs, saveSkrid, type SkridDoc, type SkridState } from './store'

export default function SkridApp(): JSX.Element {
  const [st, setSt] = useState<SkridState | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const { sideW, setSideW } = useSidebarWidth(240)

  useEffect(() => {
    void loadSkrid().then((s) => {
      setSt(s)
      setTitleDraft(s.bookTitle)
    })
  }, [])

  const persist = useCallback(async (next: SkridState) => {
    setSt(next)
    await saveSkrid(next)
  }, [])

  const addPage = useCallback(async () => {
    if (!st) return
    const n = st.docs.filter((d) => !d.kind && /^Page \d+$/.test(d.title)).length + 1
    const d = createDoc(`Page ${n}`)
    d.content = '<p></p>'
    await persist({ ...st, docs: [...st.docs, d], currentId: d.id })
    notify('Nouvelle page créée 📄')
  }, [st, persist])

  const openDoc = useCallback(
    async (id: string) => {
      if (!st) return
      await persist({ ...st, currentId: id })
    },
    [st, persist]
  )

  const renameBook = useCallback(async () => {
    if (!st) return
    const t = titleDraft.trim()
    if (!t || t === st.bookTitle) {
      setTitleDraft(st.bookTitle)
      return
    }
    await persist({ ...st, bookTitle: t })
    notify('Livre renommé')
  }, [st, titleDraft, persist])

  const duplicateDoc = useCallback(
    async (id: string) => {
      if (!st) return
      const src = st.docs.find((d) => d.id === id)
      if (!src) return
      const copy: SkridDoc = { ...src, id: createDoc('x').id, title: `${src.title} (copie)`, updatedAt: Date.now() }
      await persist({ ...st, docs: [...st.docs, copy], currentId: copy.id })
      notify('Page dupliquée')
    },
    [st, persist]
  )

  const deleteDoc = useCallback(
    async (id: string) => {
      if (!st) return
      const next: SkridState = {
        ...st,
        docs: st.docs.filter((d) => d.id !== id && d.parentId !== id),
        currentId: st.currentId === id ? (st.docs.find((d) => d.id !== id)?.id ?? null) : st.currentId
      }
      await persist(next)
      setConfirmDel(null)
      notify('Page supprimée')
    },
    [st, persist]
  )

  if (!st) return <AppSkeleton />

  const docs = orderedDocs(st.docs)
  const current = st.docs.find((d) => d.id === st.currentId) ?? docs[0] ?? null

  const sidebar = (
    <div className="skrid-side" style={{ width: sideW }}>
      <div className="skrid-side-head">
        <input
          className="skrid-book-title"
          aria-label="Titre du livre"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={() => void renameBook()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void renameBook()
          }}
        />
        <button type="button" className="skrid-new-page" aria-label="Nouvelle page" onClick={() => void addPage()}>
          ＋ Nouvelle page
        </button>
      </div>
      <div className="skrid-page-list" role="list" aria-label="Pages du livre">
        {docs.map((d) => (
          <div key={d.id} className={`skrid-page-row${current?.id === d.id ? ' active' : ''}`} role="listitem">
            <button
              type="button"
              className="skrid-page-btn"
              aria-label={`Ouvrir la page ${d.title}`}
              aria-current={current?.id === d.id ? 'page' : undefined}
              onClick={() => void openDoc(d.id)}
            >
              <span aria-hidden>{docIcon(d)}</span>
              <span className="skrid-page-title">{d.title}</span>
            </button>
            <span className="skrid-page-actions">
              <button type="button" className="skrid-mini" aria-label={`Dupliquer la page ${d.title}`} onClick={() => void duplicateDoc(d.id)}>
                ⧉
              </button>
              {confirmDel === d.id ? (
                <>
                  <button type="button" className="skrid-mini danger" aria-label={`Confirmer la suppression de ${d.title}`} onClick={() => void deleteDoc(d.id)}>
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
      <div className="skrid-doc-stub">
        <h1 className="skrid-doc-title">{current?.title ?? 'Aucune page'}</h1>
        <p className="skrid-hint">
          La feuille d’écriture (A4 + règles, ruban, autosave) arrive dans la sous-partie S2 — pour l’instant, gère les pages depuis la
          sidebar : « ＋ Nouvelle page », ouvrir, dupliquer, supprimer.
        </p>
      </div>
    </AppShell>
  )
}
