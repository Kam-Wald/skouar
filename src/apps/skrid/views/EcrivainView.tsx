import { useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { wordCount } from '../extra'
import { createDoc, docIcon, ficheTypeOf, FICHE_TYPES, orderedDocs, uid, type SkridDoc, type SkridState } from '../store'
import { exportBookPdf, pdfOptsFromState } from '../pdf'
import { SKRID_TEMPLATES } from '../templates'
import PdfOptions from '../parts/PdfOptions'
import GraphView from '../parts/GraphView'
import { buildGraph, sortEvents } from '../graph'

interface Props {
  section: 'plan' | 'fiches'
  state: SkridState
  updateDoc: (id: string, patch: Partial<SkridDoc>) => void
  setState: (fn: (s: SkridState) => SkridState) => void
  openDoc: (id: string) => void
}

export default function EccrivainView({ section, state, updateDoc, setState, openDoc }: Props): JSX.Element {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [tplOpen, setTplOpen] = useState(false)
  const [ficheType, setFicheType] = useState('perso')
  const [pdfOpen, setPdfOpen] = useState(false)
  const [sel, setSel] = useState<string[]>([])
  const [mergePair, setMergePair] = useState<[string, string] | null>(null)
  const [fusionUndo, setFusionUndo] = useState<{ title: string; docs: SkridDoc[] } | null>(null)
  const [tlOpen, setTlOpen] = useState(false)
  const [graphOpen, setGraphOpen] = useState(false)
  const fusionTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dragIdRef = useRef('')
  useDismiss('tplsk', tplOpen, () => setTplOpen(false))
  useDismiss('skpdf', pdfOpen, () => setPdfOpen(false))

  const plan = orderedDocs(state.docs.filter((d) => d.kind !== 'fiche' && d.kind !== 'memo'))
  const annexes = state.docs.filter((d) => d.kind === 'fiche' || d.kind === 'memo')

  const addChapter = (parentId: string | null = null): void => {
    setState((s) => {
      const d = createDoc('Nouveau chapitre', parentId)
      d.kind = 'chapter'
      return { ...s, docs: [...s.docs, d], currentId: d.id }
    })
    notify('Chapitre ajouté')
  }

  const addAnnexe = (kind: 'fiche' | 'memo'): void => {
    setState((s) => {
      const d = createDoc(kind === 'memo' ? 'Nouveau mémo' : 'Nouvelle fiche')
      d.kind = kind
      if (kind === 'fiche') d.ficheType = ficheType
      return { ...s, docs: [...s.docs, d], currentId: d.id }
    })
    notify(kind === 'memo' ? 'Mémo créé 📝' : 'Fiche créée')
  }

  const promote = (id: string): void => {
    updateDoc(id, { kind: 'chapter' })
    notify('Page promue en chapitre 🖋️')
  }

  const moveSibling = (id: string, dir: -1 | 1): void => {
    setState((s) => {
      const d = s.docs.find((x) => x.id === id)
      if (!d) return s
      const siblings = s.docs.filter((x) => (x.parentId ?? null) === (d.parentId ?? null))
      const i = siblings.findIndex((x) => x.id === id)
      const j = i + dir
      if (j < 0 || j >= siblings.length) return s
      const docs = [...s.docs]
      const a = docs.findIndex((x) => x.id === siblings[i].id)
      const b = docs.findIndex((x) => x.id === siblings[j].id)
      ;[docs[a], docs[b]] = [docs[b], docs[a]]
      return { ...s, docs }
    })
  }

  const descendants = (docs: SkridDoc[], id: string): SkridDoc[] => {
    const out: SkridDoc[] = []
    const walk = (pid: string): void => {
      for (const d of docs.filter((x) => (x.parentId ?? null) === pid)) {
        out.push(d)
        walk(d.id)
      }
    }
    walk(id)
    return out
  }

  const moveDocTo = (id: string, targetId: string): void => {
    setState((s) => {
      const d = s.docs.find((x) => x.id === id)
      const t = s.docs.find((x) => x.id === targetId)
      if (!d || !t || d.id === t.id) return s
      if (descendants(s.docs, id).some((x) => x.id === targetId)) return s
      const docs = s.docs.filter((x) => x.id !== id)
      if ((d.parentId ?? null) === (t.parentId ?? null)) {
        const i = docs.findIndex((x) => x.id === targetId)
        docs.splice(i, 0, { ...d, updatedAt: Date.now() })
      } else {
        docs.push({ ...d, parentId: t.id, updatedAt: Date.now() })
      }
      return { ...s, docs }
    })
    notify('Plan réordonné')
  }

  const deleteDoc = (id: string): void => {
    setState((s) => {
      const sub = [s.docs.find((d) => d.id === id), ...descendants(s.docs, id)].filter(Boolean) as SkridDoc[]
      return {
        ...s,
        docs: s.docs.filter((d) => !sub.some((x) => x.id === d.id)),
        currentId: sub.some((x) => x.id === s.currentId) ? (s.docs.find((d) => !sub.some((x) => x.id === d.id))?.id ?? null) : s.currentId
      }
    })
    setConfirmDel(null)
    notify('Supprimé')
  }

  const useTemplate = (t: (typeof SKRID_TEMPLATES)[number]): void => {
    setState((s) => {
      const d: SkridDoc = { id: uid(), title: t.title, content: t.content, updatedAt: Date.now() }
      return { ...s, docs: [...s.docs, d], currentId: d.id }
    })
    setTplOpen(false)
    notify(`Page créée depuis « ${t.name} » 📋`)
  }

  const exportBook = (): void => {
    const chapters = orderedDocs(state.docs.filter((d) => !d.kind || d.kind === 'chapter'))
    const total = chapters.reduce((a, d) => a + wordCount(d.content), 0)
    exportBookPdf(state, chapters, total, pdfOptsFromState(state))
    notify('Livre exporté en PDF 📄')
  }

  const toggleSel = (id: string): void => {
    setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 2 ? [cur[1], id] : [...cur, id]))
  }

  const doMerge = (): void => {
    if (!mergePair) return
    const [aid, bid] = mergePair
    const prevDocs = state.docs
    setState((s) => {
      const a = s.docs.find((d) => d.id === aid)
      const b = s.docs.find((d) => d.id === bid)
      if (!a || !b) return s
      const merged: SkridDoc = { ...a, content: a.content + b.content, updatedAt: Date.now() }
      return {
        ...s,
        docs: s.docs
          .filter((d) => d.id !== bid)
          .map((d) => (d.id === aid ? merged : d.parentId === bid ? { ...d, parentId: aid } : d))
      }
    })
    const a = state.docs.find((d) => d.id === aid)
    const b = state.docs.find((d) => d.id === bid)
    setMergePair(null)
    setSel([])
    setFusionUndo({ title: `${a?.title ?? ''} + ${b?.title ?? ''}`, docs: prevDocs })
    if (fusionTimer.current) clearTimeout(fusionTimer.current)
    fusionTimer.current = setTimeout(() => setFusionUndo(null), 8000)
    notify('Chapitres fusionnés 🔀')
  }

  const undoFusion = (): void => {
    if (!fusionUndo) return
    setState((s) => ({ ...s, docs: fusionUndo.docs }))
    setFusionUndo(null)
    if (fusionTimer.current) clearTimeout(fusionTimer.current)
    notify('Fusion annulée')
  }

  const renderRow = (d: SkridDoc, depth: number): JSX.Element => (
    <li key={d.id}>
      <div
        className={`skrid-plan-row${overId === d.id ? ' over skouar-drop-zone' : ''}`}
        style={{ paddingLeft: depth * 18 }}
        draggable
        onDragStart={(e) => {
          dragIdRef.current = d.id
          setDragId(d.id)
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', d.id)
        }}
        data-drop-target=""
        onDragOver={(e) => {
          e.preventDefault()
          setOverId(d.id)
        }}
        onDrop={(e) => {
          e.preventDefault()
          const id = dragIdRef.current || e.dataTransfer?.getData('text/plain') || ''
          setOverId(null)
          setDragId(null)
          if (id && id !== d.id) moveDocTo(id, d.id)
        }}
        onDragEnd={() => {
          setDragId(null)
          setOverId(null)
        }}
      >
        {d.kind === 'chapter' && (
          <input
            type="checkbox"
            className="skrid-sel"
            aria-label={`Sélectionner ${d.title} pour la fusion`}
            checked={sel.includes(d.id)}
            onChange={() => toggleSel(d.id)}
          />
        )}
        <span className="skrid-drag" aria-hidden>
          ⸬
        </span>
        <button type="button" className="skrid-plan-item" aria-label={`Ouvrir ${d.title}`} onClick={() => openDoc(d.id)}>
          <span className="skrid-doc-count">{wordCount(d.content)}</span>
          {d.title.trim() || 'Sans titre'}
          {d.kind !== 'chapter' && <em className="skrid-page-tag">page</em>}
        </button>
        <input
          className="skrid-input skrid-target-row"
          aria-label={`Objectif de mots de ${d.title}`}
          type="number"
          min={0}
          max={999999}
          title="Objectif de mots 🎯"
          value={d.wordTarget ?? 0}
          onChange={(e) => updateDoc(d.id, { wordTarget: Math.max(0, Number(e.target.value)) })}
        />
        <button type="button" className="skrid-mini" aria-label={`Monter ${d.title}`} onClick={() => moveSibling(d.id, -1)}>
          ↑
        </button>
        <button type="button" className="skrid-mini" aria-label={`Descendre ${d.title}`} onClick={() => moveSibling(d.id, 1)}>
          ↓
        </button>
        {!d.kind && (
          <button type="button" className="skrid-mini" aria-label={`Promouvoir ${d.title} en chapitre`} title="Promouvoir en chapitre" onClick={() => promote(d.id)}>
            🖋️
          </button>
        )}
        <button type="button" className="skrid-mini" aria-label={`Nouveau sous-chapitre de ${d.title}`} onClick={() => addChapter(d.id)}>
          ＋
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
          <button type="button" className="skrid-mini" aria-label={`Supprimer ${d.title}`} onClick={() => setConfirmDel(d.id)}>
            ✕
          </button>
        )}
      </div>
      <ul className="skrid-plan-sub">{state.docs.filter((x) => x.parentId === d.id && x.kind !== 'fiche' && x.kind !== 'memo').map((c) => renderRow(c, depth + 1))}</ul>
    </li>
  )

  return (
    <div className="skrid-ecrivain">
      {section === 'plan' && (<section className="skrid-card">
        <div className="skrid-card-head">
          <h2 className="skrid-card-title">🖋️ Plan du livre — {state.bookTitle}</h2>
          <div className="skrid-card-actions">
            <button type="button" className="skrid-btn primary" aria-label="Nouveau chapitre" onClick={() => addChapter(null)}>
              ＋ Nouveau chapitre
            </button>
            <button type="button" className="skrid-btn" aria-label="Exporter le livre en PDF" onClick={exportBook}>
              📄 Livre en PDF
            </button>
            <button type="button" className="skrid-btn" aria-label="Options PDF du livre" onClick={() => setPdfOpen(true)}>
              ⚙️ Options PDF
            </button>
            <button type="button" className="skrid-btn" aria-label="Ouvrir la galerie de templates" onClick={() => setTplOpen(true)}>
              📋 Templates ({SKRID_TEMPLATES.length})
            </button>
            {sel.length === 2 && (
              <button type="button" className="skrid-btn" aria-label="Fusionner les 2 chapitres sélectionnés" onClick={() => setMergePair([sel[0], sel[1]])}>
                🔀 Fusionner les 2 chapitres
              </button>
            )}
          </div>
        </div>
        {mergePair && (
          <div className="skrid-merge-confirm" role="alert">
            <span>
              Ajouter le contenu de « {state.docs.find((d) => d.id === mergePair[1])?.title} » à la fin de «{' '}
              {state.docs.find((d) => d.id === mergePair[0])?.title} » (
              {wordCount(state.docs.find((d) => d.id === mergePair[0])?.content ?? '')} +{' '}
              {wordCount(state.docs.find((d) => d.id === mergePair[1])?.content ?? '')} mots) ?
            </span>
            <button type="button" className="skrid-btn primary" aria-label="Confirmer la fusion" onClick={doMerge}>
              Fusionner
            </button>
            <button type="button" className="skrid-mini" aria-label="Annuler la fusion" onClick={() => setMergePair(null)}>
              ✕
            </button>
          </div>
        )}
        {fusionUndo && (
          <div className="skrid-fusion-banner" role="status">
            Fusion effectuée ({fusionUndo.title})
            <button type="button" className="skrid-mini" aria-label="Annuler la fusion effectuée" onClick={undoFusion}>
              Annuler
            </button>
          </div>
        )}
        <ul className="skrid-plan">{plan.map((d) => renderRow(d, 0))}</ul>
        {plan.length === 0 && <p className="skrid-hint">Aucune page — crée un chapitre ou une page depuis la vue Document.</p>}
      </section>)}

      {section === 'fiches' && (<section className="skrid-card">
        <div className="skrid-card-head">
          <h2 className="skrid-card-title">🗂️ Fiches & mémos ({annexes.length})</h2>
          <div className="skrid-card-actions">
            <select className="skrid-select" aria-label="Type de la nouvelle fiche" value={ficheType} onChange={(e) => setFicheType(e.target.value)}>
              {FICHE_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.icon} {t.label}
                </option>
              ))}
            </select>
            <button type="button" className="skrid-btn" aria-label="Nouvelle fiche" onClick={() => addAnnexe('fiche')}>
              ＋ Fiche
            </button>
            <button type="button" className="skrid-btn" aria-label="Nouveau mémo" onClick={() => addAnnexe('memo')}>
              ＋ Mémo 📝
            </button>
            <button type="button" className="skrid-btn" aria-label="Afficher la chronologie des événements" aria-pressed={tlOpen} onClick={() => { setTlOpen((o) => !o); setGraphOpen(false) }}>
              🕰️ Chronologie
            </button>
            <button type="button" className="skrid-btn" aria-label="Afficher la carte des relations" aria-pressed={graphOpen} onClick={() => { setGraphOpen((o) => !o); setTlOpen(false) }}>
              🕸️ Relations
            </button>
          </div>
        </div>
        {tlOpen && (
          <div className="skrid-tl">
            <h3 className="skrid-card-title">🕰️ Chronologie du livre</h3>
            {sortEvents(state.docs).length === 0 && <p className="skrid-hint">Aucune fiche « Événement » — crée-en une avec un champ Date (JJ/MM/AAAA).</p>}
            <ol className="skrid-tl-list">
              {sortEvents(state.docs).map((d) => (
                <li key={d.id}>
                  <button type="button" className="skrid-ver-row" aria-label={`Ouvrir l'événement ${d.title}`} onClick={() => openDoc(d.id)}>
                    <strong>{d.fields?.Date || 'sans date'}</strong> — {d.title}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
        {graphOpen && (
          <div className="skrid-graph-wrap">
            <h3 className="skrid-card-title">🕸️ Carte des relations (Personnages)</h3>
            <p className="skrid-hint">Champ « Relations » d'une fiche Personnage : une ligne « Nom : nature » par lien. Cliquez un nœud pour ouvrir la fiche.</p>
            <GraphView nodes={buildGraph(state.docs).nodes} edges={buildGraph(state.docs).edges} onOpen={openDoc} />
          </div>
        )}
        <div className="skrid-annexes">
          {annexes.map((d) => (
            <button
              key={d.id}
              type="button"
              className="skrid-annexe-card"
              aria-label={`Ouvrir ${d.kind === 'memo' ? 'le mémo' : 'la fiche'} ${d.title}`}
              onClick={() => openDoc(d.id)}
            >
              <span className="skrid-annexe-ic" aria-hidden>
                {docIcon(d)}
              </span>
              <span className="skrid-annexe-title">{d.title.trim() || 'Sans titre'}</span>
              <span className="skrid-annexe-meta">
                {d.kind === 'fiche' ? ficheTypeOf(d).label : 'Mémo'}
                {d.pinned ? ' 📌' : ''}
              </span>
              {d.color && <span className="skrid-dot" style={{ background: d.color }} aria-hidden />}
            </button>
          ))}
          {annexes.length === 0 && <p className="skrid-hint">Aucune fiche ni mémo — crée-en un ci-dessus.</p>}
        </div>
      </section>)}

      {pdfOpen && (
        <div className="skrid-pop-backdrop">
          <PdfOptions state={state} setState={setState} />
        </div>
      )}

      {tplOpen && (
        <div className="skrid-pop-backdrop">
          <div className="skrid-pop skrid-tpl-pop" data-pop="tplsk" role="dialog" aria-label="Galerie de templates">
            <h3>📋 Templates ({SKRID_TEMPLATES.length})</h3>
            <p className="skrid-hint">Crée une nouvelle page pré-remplie dans le livre courant.</p>
            <div className="skrid-tpl-grid">
              {SKRID_TEMPLATES.map((t) => (
                <button key={t.name} type="button" className="skrid-tpl-card" aria-label={`Créer depuis le template ${t.name}`} onClick={() => useTemplate(t)}>
                  <span aria-hidden>{t.icon}</span>
                  <strong>{t.name}</strong>
                  <em>{t.tag}</em>
                </button>
              ))}
            </div>
            <div className="skrid-pop-actions">
              <button type="button" className="skrid-btn" onClick={() => setTplOpen(false)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
