import { ArrowDownRight, ChevronLeft, ChevronRight, Circle, Ellipsis, Highlighter, MessageSquare, MousePointer2, PenLine, PenTool, Search, Stamp, Type } from 'lucide-react'
import { useDismiss } from '../../shared/useDismiss'
import { ThumbSlot } from './Thumb'
import { useEffect, useRef, useState, type ChangeEvent as ReactChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { snapshotBeforeImport } from '../../shared/backup'
import { COLORS, iconOf, SIGN_SIZES, STAMPS, TEXT_SIZES, TOOLS } from './annot'
import { flattenAnnotated } from './flatten'
import { ab, downloadBlob, safeName } from './logic'
import ContentExportMenu from '../../shared/ContentExportMenu'
import { onCmd } from '../../shared/cmdbar'
import { pageToPngBlob } from './pdf'
import OcrPanel from './OcrPanel'
import { replaceAnnots, restoreAnnots, type MargeAnnot, type MargeDoc } from './store'
import type { FormFieldInfo } from './forms'
import { ZOOMS, type DocViewer } from './viewer'

const BASE = import.meta.env.BASE_URL

interface Props {
  doc: MargeDoc
  v: DocViewer
  children: ReactNode
  viewportRef: RefObject<HTMLDivElement>
  onSaveForm: (bytes: Uint8Array) => void
  onOpenPages: () => void
  onToast: (msg: string, action?: () => void) => void
}

export default function DocWorkspace({ doc, v, children, viewportRef, onSaveForm, onOpenPages, onToast }: Props) {
  const jsonRef = useRef<HTMLInputElement>(null)
  const [panel, setPanel] = useState<'pages' | 'notes' | 'form' | 'ocr' | null>(null)
  const [toolPanel, setToolPanel] = useState<'tools' | 'options' | 'signature' | 'view' | null>(null)
  useDismiss('marge-tool-panel', toolPanel !== null, () => setToolPanel(null))
  const togglePanel = (next: typeof panel) => { setPanel(panel === next ? null : next); setToolPanel(null) }
  const toggleToolPanel = (next: typeof toolPanel) => setToolPanel(toolPanel === next ? null : next)
  const icons = { select: MousePointer2, hl: Highlighter, note: MessageSquare, text: Type, sign: PenTool, ink: PenLine, arrow: ArrowDownRight, circle: Circle, stamp: Stamp }
  const primary = ['select', 'hl', 'note', 'text', 'sign'] as const
  const isPrimary = (id: string) => primary.some((tool) => tool === id)
  const toolButton = (t: typeof TOOLS[number]) => {
    const Icon = icons[t.id]
    return <button key={t.id} type="button" className={`marge-tool${v.tool === t.id ? ' active' : ''}`}
      aria-label={t.label} aria-pressed={v.tool === t.id} title={`${t.label} (touche ${t.key})`}
      onClick={() => { v.setTool(t.id); setToolPanel(t.id === 'sign' && toolPanel !== 'signature' ? 'signature' : null) }}>
      <Icon size={18} aria-hidden />
    </button>
  }
  const fitted = useRef(false)
  useEffect(() => {
    const viewport = viewportRef.current
    if (fitted.current || !viewport || !v.numPages || !viewport.clientWidth) return
    fitted.current = true
    if (viewport.clientWidth < 680) v.fitWidth(viewport.clientWidth)
  }, [v.numPages, v.fitWidth, viewportRef])
  const exportPng = async (): Promise<void> => {
    const buf = await doc.data.arrayBuffer()
    const blob = await pageToPngBlob(buf, v.page, 2)
    downloadBlob(blob, `${safeName(doc.title.replace(/\.pdf$/i, ''))}-p${v.page}.png`)
  }

  const exportReading = async (): Promise<void> => {
    const md = await v.readingList()
    if (md) downloadBlob(new Blob([md], { type: 'text/markdown' }), `${safeName(doc.title.replace(/\.pdf$/i, ''))}-fiche-de-lecture.md`)
  }

  // exports déclenchés depuis la palette de commandes (Ctrl+K) de Marge
  useEffect(() => onCmd<{ type: string; kind?: string }>('marge', (d) => {
    if (!d || d.type !== 'export') return
    if (d.kind === 'png') void exportPng()
    else if (d.kind === 'pdf') void exportFlat()
    else if (d.kind === 'original') downloadBlob(doc.data, `${safeName(doc.title.replace(/\.pdf$/i, ''))}.pdf`)
    else if (d.kind === 'json') exportJson()
    else if (d.kind === 'reading') void exportReading()
  }), [doc.id])

  const exportJson = (): void => {
    const payload = { title: doc.title, exportedAt: new Date().toISOString(), annots: v.annots, pageNotes: v.pageNotes }
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `${safeName(doc.title.replace(/\.pdf$/i, ''))}-annotations.json`)
  }

  const exportFlat = async (): Promise<void> => {
    const buf = await doc.data.arrayBuffer()
    let fontBytes: ArrayBuffer | undefined
    try {
      const r = await fetch(`${BASE}pdfjs/standard_fonts/LiberationSans-Regular.ttf`)
      if (r.ok) fontBytes = await r.arrayBuffer()
    } catch {
      // repli sur Helvetica si la police embarquée n'est pas joignable
    }
    const bytes = await flattenAnnotated(new Uint8Array(buf), v.annots, fontBytes)
    downloadBlob(new Blob([ab(bytes)], { type: 'application/pdf' }), `${safeName(doc.title.replace(/\.pdf$/i, ''))}-annote.pdf`)
  }

  const onJsonFile = async (e: ReactChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    let data: unknown
    try {
      data = JSON.parse(new TextDecoder().decode(await f.arrayBuffer()))
    } catch {
      onToast('Fichier JSON invalide ✕')
      return
    }
    const arr = Array.isArray(data) ? data : (data as { annots?: unknown })?.annots
    if (!Array.isArray(arr)) {
      onToast('Fichier JSON invalide ✕')
      return
    }
    const annots = arr.filter(
      (a): a is MargeAnnot => !!a && typeof a === 'object' && typeof (a as MargeAnnot).page === 'number' && typeof (a as MargeAnnot).type === 'string'
    )
    if (!annots.length) {
      onToast('Aucune annotation valide dans le fichier')
      return
    }
    await snapshotBeforeImport()
    const before = v.annots
    await replaceAnnots(doc.id, annots)
    await v.reloadAnnots()
    onToast(`Annotations importées (${annots.length}) ⬆`, () => {
      void restoreAnnots(doc.id, before).then(() => v.reloadAnnots())
    })
  }
  return (
    <section className="marge-workspace" aria-label="PDF ouvert">
      <div className="marge-reader-toolbar" aria-label="Commandes du document">
        <strong className="marge-reader-title" title={doc.title}>{doc.title}</strong>
        <button type="button" className="db-btn" title="Gérer les pages" onClick={onOpenPages}>Organiser les pages</button>
        <ContentExportMenu actions={[
          { id: 'png', label: `Exporter la page ${v.page} en PNG`, run: exportPng },
          { id: 'original', label: 'Télécharger le PDF original', run: () => downloadBlob(doc.data, `${safeName(doc.title.replace(/\.pdf$/i, ''))}.pdf`) },
          { id: 'pdf', label: 'Exporter ce PDF annoté', run: exportFlat },
          { id: 'notes', label: 'Exporter les annotations + notes (JSON)', run: exportJson },
          { id: 'reading', label: 'Exporter la fiche de lecture (Markdown)', run: exportReading }
        ]} />
        <button type="button" className="db-btn" data-pop="margesearch" aria-expanded={v.searchOpen} aria-label="Rechercher dans le PDF" title="Rechercher dans le PDF" onClick={() => v.searchOpen ? v.closeSearch() : v.setSearchOpen(true)}><Search size={16} aria-hidden /></button>
        <div className="marge-reader-group" aria-label="Zoom">
          <button type="button" className="db-btn" aria-label="Zoom arrière" onClick={() => v.zoomTo(v.scale / 1.2)}>−</button>
          <select className="db-input" aria-label="Zoom" value={v.scale} onChange={(e) => v.zoomTo(Number(e.target.value))}>
            {[...new Set([...ZOOMS, v.scale])].sort((a, b) => a - b).map((z) => <option key={z} value={z}>{Math.round(z * 100)} %</option>)}
          </select>
          <button type="button" className="db-btn" aria-label="Zoom avant" onClick={() => v.zoomTo(v.scale * 1.2)}>+</button>
        </div>
        <div className="marge-reader-group" aria-label="Navigation dans les pages">
          <button type="button" className="db-btn" aria-label="Page précédente" disabled={v.page <= 1} onClick={() => v.gotoPage(v.page - 1)}><ChevronLeft size={16} aria-hidden /></button>
          <input className="db-input marge-page-in" aria-label="Numéro de page" type="number" min={1} max={v.numPages} value={v.page} onChange={(e) => { if (e.target.value) v.gotoPage(Number(e.target.value)) }} />
          <span className="marge-muted">/ {v.numPages}</span>
          <button type="button" className="db-btn" aria-label="Page suivante" disabled={v.page >= v.numPages} onClick={() => v.gotoPage(v.page + 1)}><ChevronRight size={16} aria-hidden /></button>
        </div>
        <div className="marge-reader-menu" data-pop="marge-tool-panel">
          <button type="button" className="db-btn" aria-expanded={toolPanel === 'view'} onClick={() => toggleToolPanel('view')}>Affichage</button>
          <div className="marge-reader-pop marge-display-pop" hidden={toolPanel !== 'view'}>
            <button type="button" className="db-btn" onClick={() => { if (viewportRef.current) v.fitWidth(viewportRef.current.clientWidth); setToolPanel(null) }}>Ajuster à la largeur</button>
            <button type="button" className="db-btn" aria-pressed={v.twoPages} onClick={v.toggleTwoPages}>Deux pages</button>
            <button type="button" className="db-btn" onClick={() => v.rotate(270)}>Rotation à gauche</button>
            <button type="button" className="db-btn" onClick={() => v.rotate(90)}>Rotation à droite</button>
            <button type="button" className="db-btn" aria-pressed={v.night} onClick={v.toggleNight}>Inverser les couleurs du PDF</button>
            <button type="button" className="db-btn" onClick={() => { v.setPresent(true); setToolPanel(null) }}>Présenter</button>
          </div>
        </div>
        <div className="marge-reader-group">
          <button type="button" className="db-btn" aria-label="Annuler l’annotation" title="Annuler la dernière action (Ctrl+Z)" disabled={!v.canUndo} onClick={() => void v.undo()}>↶</button>
          <button type="button" className="db-btn" aria-label="Rétablir l’annotation" title="Rétablir (Ctrl+Y / Ctrl+Maj+Z)" disabled={!v.canRedo} onClick={() => void v.redo()}>↷</button>
        </div>
        <div className="marge-reader-group marge-reader-panels">
          <button type="button" className="db-btn" aria-expanded={panel === 'pages'} onClick={() => togglePanel('pages')}>Vignettes</button>
          <button type="button" className="db-btn" aria-expanded={panel === 'notes'} onClick={() => togglePanel('notes')}>Notes</button>
          <button type="button" className="db-btn" aria-expanded={panel === 'form'} onClick={() => togglePanel('form')}>Formulaire</button>
          <button type="button" className="db-btn" data-pop="marge-ocr" aria-label="Reconnaître le texte (OCR)" aria-expanded={panel === 'ocr'} onClick={() => togglePanel('ocr')}>OCR</button>
        </div>
      </div>
      <div className="marge-reader-body">
        <div className="marge-reader-stage">
          <div className="marge-reader-palette" data-pop="marge-tool-panel">
            <div className="marge-palette-tools" role="group" aria-label="Outils du PDF">
              {primary.map((id) => toolButton(TOOLS.find((tool) => tool.id === id)!))}
              <button type="button" className="marge-tool" aria-label="Autres outils" aria-expanded={toolPanel === 'tools'} onClick={() => toggleToolPanel('tools')}><Ellipsis size={18} aria-hidden /></button>
              <button type="button" className="marge-tool" aria-expanded={toolPanel === 'options'} onClick={() => toggleToolPanel('options')}>Options</button>
            </div>
            <div className="marge-reader-pop" hidden={toolPanel !== 'tools'} role="group" aria-label="Autres outils">
              {TOOLS.filter((tool) => !isPrimary(tool.id)).map(toolButton)}
            </div>
            <div className="marge-reader-pop" hidden={toolPanel !== 'options'} aria-label="Options d’annotation">
              <div className="marge-colors">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    className={`marge-dot${v.color === c ? ' on' : ''}`}
                    style={{ background: c }}
                    onClick={() => v.setColor(c)}
                    title={c}
                  />
                ))}
              </div>
              {v.tool === 'stamp' && (
                <select className="db-input" value={v.stampIdx} onChange={(e) => v.setStampIdx(Number(e.target.value))} title="Tampon">
                  {STAMPS.map((s, i) => (
                    <option key={s} value={i}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
              {v.tool === 'text' && (
                <select className="db-input" value={v.textSize} onChange={(e) => v.setTextSize(Number(e.target.value))} title="Taille du texte">
                  {TEXT_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}px
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="marge-reader-pop marge-sign-pop" hidden={toolPanel !== 'signature'} aria-label="Signature">
                <select
                  className="db-input marge-signsize-sel"
                  value={String(v.signSize)}
                  onChange={(e) => v.setSignSize(Number(e.target.value))}
                  title="Taille de la signature posée"
                >
                  {SIGN_SIZES.map((s, i) => (
                    <option key={s.label} value={i}>
                      {s.label} ({s.w}×{s.h})
                    </option>
                  ))}
                </select>
              <div className="marge-side-label">Signatures ({v.signatures.length})</div>
              <div className="marge-signs">
                {v.signatures.map((s) => (
                  <div
                    key={s.id}
                    className={`marge-sign-row${v.activeSign()?.id === s.id ? ' on' : ''}`}
                    onClick={() => v.setActiveSign(s.id)}
                    title="Définir comme signature active"
                  >
                    <img src={s.dataUrl} alt={s.name} className="marge-sign-thumb" draggable={false} />
                    <span className="marge-annot-txt">{s.name}</span>
                    <button
                      className="marge-annot-del"
                      title="Supprimer la signature"
                      onClick={(e) => {
                        e.stopPropagation()
                        void v.removeSignature(s.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {v.signatures.length === 0 && <p className="marge-empty">Aucune signature enregistrée.</p>}
              </div>
              <details className="marge-sign-new"><summary>Ajouter une signature</summary><SignPad v={v} /></details>
            </div>
          </div>
          <div ref={viewportRef} className="marge-reader-viewport">{children}</div>
        </div>
        <aside className="marge-reader-panel" hidden={!panel} aria-label="Détails du PDF">
          <button type="button" className="db-btn marge-panel-close" aria-label="Fermer le panneau du PDF" onClick={() => setPanel(null)}>×</button>
          <div hidden={panel !== 'pages'}>
            {v.outline.length > 0 && (
              <>
                <div className="marge-side-label">Sommaire</div>
                <div className="marge-outline">
                  {v.outline.map((o, i) => (
                    <button key={i} className="marge-outline-item" onClick={() => v.gotoPage(o.page)}>
                      {o.title}
                      <span className="marge-muted">p.{o.page}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="marge-side-label">Pages</div>
            <div className="marge-thumbs">
              {Array.from({ length: v.numPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  className={`marge-thumb${p === v.page ? ' on' : ''}`}
                  onClick={() => v.gotoPage(p)}
                  aria-label={`Page ${p}`}
                >
                  {panel === 'pages' && <ThumbSlot doc={doc} page={p} width={64} />}
                  <span className="marge-muted">{p}</span>
                </button>
              ))}
            </div>
          </div>
          <div hidden={panel !== 'notes'}>
            <div className="marge-side-label">Note de page {v.page}</div>
            <PageNotePanel v={v} />
            <div className="marge-side-label">Annotations ({v.annots.length + v.pageNotes.length})</div>
            <div className="marge-annots-actions">
              <button className="db-btn" title="Importer un export JSON (snapshot automatique avant import)" onClick={() => jsonRef.current?.click()}>
                Importer des annotations
              </button>
              <input ref={jsonRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onJsonFile(e)} />
            </div>
            <div className="marge-annots">
              {[
                ...v.annots.map((a) => ({ kind: 'a' as const, at: a.at, page: a.page, a })),
                ...v.pageNotes.map((n) => ({ kind: 'n' as const, at: n.at, page: n.page, n }))
              ]
                .sort((x, y) => x.page - y.page || x.at - y.at)
                .map((r) =>
                  r.kind === 'a' ? (
                    <div key={r.a.id} className="marge-annot-row" onClick={() => v.gotoPage(r.page)}>
                      <span className="marge-dot" style={{ background: r.a.color }} />
                      <span className="marge-annot-txt">
                        {iconOf(r.a.type)} p.{r.page}
                        {r.a.text ? ` — ${r.a.text.slice(0, 40)}` : ''}
                      </span>
                      <button
                        className="marge-annot-del"
                        title="Supprimer l'annotation (Ctrl+Z pour annuler)"
                        onClick={(e) => {
                          e.stopPropagation()
                          void v.removeAnnot(r.a.id)
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <div key={r.n.id} className="marge-annot-row" onClick={() => v.gotoPage(r.page)}>
                      <span className="marge-dot" style={{ background: '#9aa5b1' }} />
                      <span className="marge-annot-txt">
                        📝 p.{r.page} — note de page{r.n.text ? ` : ${r.n.text.slice(0, 40)}` : ''}
                      </span>
                      <button
                        className="marge-annot-del"
                        title="Supprimer la note de page"
                        onClick={(e) => {
                          e.stopPropagation()
                          void v.removePageNote(r.n.id)
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )
                )}
              {v.annots.length + v.pageNotes.length === 0 && <p className="marge-empty">Aucune annotation — choisis un outil ci-dessus.</p>}
            </div>
          </div>
          <div hidden={panel !== 'form'}>
            <div className="marge-side-label">Formulaire{v.formFields.length > 0 ? ` (${v.formFields.length})` : ''}</div>
            {v.formFields.length > 0 ? (
              <div className="marge-form">
                {v.formFields.map((f) => (
                  <FormRow key={f.name} f={f} v={v} />
                ))}
                <div className="marge-signpad-row">
                  <button
                    className="db-btn"
                    title="Écrire les valeurs dans le PDF lui-même (annulable)"
                    onClick={() => void v.saveForm().then((b) => b && onSaveForm(b))}
                  >
                    💾 Enregistrer dans le PDF
                  </button>
                </div>
              </div>
            ) : (
              v.numPages > 0 && <p className="marge-empty marge-form-empty">Pas de champs de formulaire — remplis visuellement avec l'outil Texte (touche 6).</p>
            )}
          </div>
          {panel === 'ocr' && <OcrPanel doc={doc} numPages={v.numPages} onJumpToPage={(p) => v.gotoPage(p)} onClose={() => setPanel(null)} />}
        </aside>
      </div>
    </section>
  )
}

function FormRow({ f, v }: { f: FormFieldInfo; v: DocViewer }) {
  const [val, setVal] = useState<string | boolean>(f.value)
  useEffect(() => {
    setVal(f.value)
  }, [f.name, f.value])
  return (
    <div className="marge-form-row" onClick={() => v.gotoPage(f.page)} title={`${f.name} — aller à la page ${f.page}`}>
      <span className="marge-annot-txt">
        p.{f.page} · {f.name}
      </span>
      {f.type === 'text' && (
        <input
          className="db-input"
          value={String(val)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setVal(e.target.value)
            v.setFormField(f.name, e.target.value)
          }}
        />
      )}
      {f.type === 'check' && (
        <input
          type="checkbox"
          checked={Boolean(val)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setVal(e.target.checked)
            v.setFormField(f.name, e.target.checked)
          }}
        />
      )}
      {(f.type === 'list' || f.type === 'radio') && (
        <select
          className="db-input"
          value={String(val)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            setVal(e.target.value)
            v.setFormField(f.name, e.target.value)
          }}
        >
          <option value="">—</option>
          {(f.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )}
      {f.type === 'other' && <span className="marge-muted">?</span>}
    </div>
  )
}

function SignPad({ v }: { v: DocViewer }) {
  const cvRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [name, setName] = useState('')
  const [dirty, setDirty] = useState(false)

  const ctx = (): CanvasRenderingContext2D | null => cvRef.current?.getContext('2d') ?? null

  const pos = (e: ReactPointerEvent): { x: number; y: number } => {
    const r = cvRef.current?.getBoundingClientRect()
    const cv = cvRef.current
    return { x: (e.clientX - (r?.left ?? 0)) * (cv?.width ?? 1) / (r?.width || 1), y: (e.clientY - (r?.top ?? 0)) * (cv?.height ?? 1) / (r?.height || 1) }
  }

  const onDown = (e: ReactPointerEvent): void => {
    const c = ctx()
    if (!c) return
    e.preventDefault()
    drawing.current = true
    const { x, y } = pos(e)
    c.strokeStyle = '#1a1d23'
    c.lineWidth = 2.5
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.beginPath()
    c.moveTo(x, y)
  }

  const onMove = (e: ReactPointerEvent): void => {
    if (!drawing.current) return
    const c = ctx()
    if (!c) return
    const { x, y } = pos(e)
    c.lineTo(x, y)
    c.stroke()
    setDirty(true)
  }

  const onUp = (): void => {
    drawing.current = false
  }

  const clear = (): void => {
    const c = ctx()
    const cv = cvRef.current
    if (c && cv) {
      c.clearRect(0, 0, cv.width, cv.height)
      setDirty(false)
    }
  }

  const save = (): void => {
    const cv = cvRef.current
    if (!cv || !dirty || !name.trim()) return
    void v.addSignature(name.trim(), cv.toDataURL('image/png')).then(() => {
      setName('')
      clear()
    })
  }

  return (
    <div className="marge-signpad">
      <canvas
        ref={cvRef}
        className="marge-signpad-cv"
        width={300}
        height={120}
        aria-label="Zone de dessin de la signature"
        onPointerDown={(event) => { event.currentTarget.setPointerCapture?.(event.pointerId); onDown(event) }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      <input className="db-input" placeholder="Nom de la signature (« Camille »…)" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="marge-signpad-row">
        <button className="db-btn" onClick={clear}>
          Effacer
        </button>
        <button className="db-btn" disabled={!dirty || !name.trim()} onClick={save}>
          Enregistrer
        </button>
      </div>
    </div>
  )
}

function PageNotePanel({ v }: { v: DocViewer }) {
  const note = v.pageNotes.find((n) => n.page === v.page)
  const [text, setText] = useState('')
  useEffect(() => {
    setText(note?.text ?? '')
  }, [note?.id, note?.text, v.page])
  return (
    <div className="marge-pagenote">
      <textarea
        className="db-input marge-pn-ta"
        placeholder="Ce que recèle cette page…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="db-btn" onClick={() => void v.savePageNote(v.page, text)}>
        Enregistrer la note
      </button>
    </div>
  )
}
