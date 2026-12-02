import DocThumb from './Thumb'
import { useEffect, useRef, useState, type ChangeEvent as ReactChangeEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { snapshotBeforeImport } from '../../shared/backup'
import { COLORS, iconOf, SIGN_SIZES, STAMPS, TEXT_SIZES, TOOLS } from './annot'
import { flattenAnnotated } from './flatten'
import { ab, downloadBlob, safeName } from './logic'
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
  onClose: () => void
  onSaveForm: (bytes: Uint8Array) => void
  onOpenPages: () => void
  onToast: (msg: string, action?: () => void) => void
}

export default function DocSidebar({ doc, v, onClose, onSaveForm, onOpenPages, onToast }: Props) {
  const jsonRef = useRef<HTMLInputElement>(null)
  const [ocrOpen, setOcrOpen] = useState(false)
  const exportPng = async (): Promise<void> => {
    const buf = await doc.data.arrayBuffer()
    const blob = await pageToPngBlob(buf, v.page, 2)
    downloadBlob(blob, `${safeName(doc.title.replace(/\.pdf$/i, ''))}-p${v.page}.png`)
  }

  const exportReading = async (): Promise<void> => {
    const md = await v.readingList()
    if (md) downloadBlob(new Blob([md], { type: 'text/markdown' }), `${safeName(doc.title.replace(/\.pdf$/i, ''))}-fiche-de-lecture.md`)
  }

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

  // Barre commune (lot 4) : les exports du PDF ouvert passent par skouar:cmd:marge
  useEffect(() => {
    return onCmd<{ type: string; kind?: string }>('marge', (d) => {
      if (!d || d.type !== 'export') return
      if (d.kind === 'flat') void exportFlat()
      else if (d.kind === 'png') void exportPng()
      else if (d.kind === 'reading') void exportReading()
      else if (d.kind === 'json') exportJson()
      else if (d.kind === 'orig') downloadBlob(doc.data, `${safeName(doc.title)}.pdf`)
    })
  })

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
    <>
      <div className="marge-side">
        <button className="db-btn marge-side-btn" onClick={onClose}>
          ← Bibliothèque
        </button>
      </div>
      <div className="marge-side marge-side-scroll">
        <div className="marge-side-label">Outils</div>
        <div className="marge-tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`marge-tool${v.tool === t.id ? ' active' : ''}`}
              onClick={() => v.setTool(t.id)}
              title={`${t.label} (touche ${t.key})`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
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
        {v.tool === 'sign' && (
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
        )}
        <div className="marge-viewopts">
          <button className="db-btn" title="Annuler la dernière action (Ctrl+Z)" disabled={!v.canUndo} onClick={() => void v.undo()}>
            ↶ Annuler
          </button>
          <button className="db-btn" title="Rétablir (Ctrl+Y / Ctrl+Maj+Z)" disabled={!v.canRedo} onClick={() => void v.redo()}>
            ↷ Rétablir
          </button>
        </div>
        <div className="marge-side-label">Zoom / page</div>
        <div className="marge-viewopts">
          <select
            className="db-input"
            value={String(v.scale)}
            onChange={(e) => v.zoomTo(Number(e.target.value))}
            title="Zoom"
          >
            {ZOOMS.map((z) => (
              <option key={z} value={String(z)}>
                {Math.round(z * 100)} %
              </option>
            ))}
          </select>
          <button
            className="db-btn"
            title="Ajuster à la largeur"
            onClick={() => {
              const root = document.querySelector('.marge-main') as HTMLElement | null
              if (root) v.fitWidth(root.clientWidth)
            }}
          >
            ↔ largeur
          </button>
        </div>
        <div className="marge-viewopts">
          <button className="db-btn" onClick={() => v.gotoPage(v.page - 1)} disabled={v.page <= 1}>
            ‹
          </button>
          <input
            className="db-input marge-page-in"
            type="number"
            min={1}
            max={v.numPages}
            value={v.page}
            onChange={(e) => v.gotoPage(Number(e.target.value) || 1)}
          />
          <span className="marge-muted">/ {v.numPages}</span>
          <button className="db-btn" onClick={() => v.gotoPage(v.page + 1)} disabled={v.page >= v.numPages}>
            ›
          </button>
        </div>
        <div className="marge-viewopts">
          <button
            className={`db-btn${v.twoPages ? ' active' : ''}`}
            title="2 pages côte à côte"
            onClick={v.toggleTwoPages}
          >
            ▥ 2 pages
          </button>
          <button className="db-btn" title="Rotation -90°" onClick={() => v.rotate(270)}>
            ⟲
          </button>
          <button className="db-btn" title="Rotation +90°" onClick={() => v.rotate(90)}>
            ⟳
          </button>
          <button
            className={`db-btn${v.night ? ' active' : ''}`}
            title="Mode nuit (inversion)"
            onClick={v.toggleNight}
          >
            🌙
          </button>
          <button className="db-btn" title="Mode présentation (plein écran, Échap pour sortir)" onClick={() => v.setPresent(true)}>
            ⛶ présenter
          </button>
          <button className="db-btn" title="Rechercher (Ctrl+F)" onClick={() => v.setSearchOpen(true)}>
            🔍 rechercher
          </button>
          <button className="db-btn" title="Gérer les pages : réordonner, extraire, insérer, page blanche, rotation définitive (nouveau document)" onClick={onOpenPages}>
            🗒 pages
          </button>
          <button className="db-btn" title="Reconnaître le texte (OCR local, hors ligne après préparation)" aria-label="Reconnaître le texte (OCR)" onClick={() => setOcrOpen(true)}>
            🔤 OCR
          </button>
          <button className="db-btn marge-png-btn" title={`Exporter la page ${v.page} en PNG (×2)`} onClick={() => void exportPng()}>
            ⬇ PNG p.{v.page}
          </button>
          <button className="db-btn" title="Fiche de lecture : surlignages et notes par page, export Markdown réutilisable dans l'appli de texte" onClick={() => void exportReading()}>
            📖 fiche de lecture
          </button>
        </div>
        <div className="marge-side-label">Note de page {v.page}</div>
        <PageNotePanel v={v} />
        {ocrOpen && (
          <OcrPanel doc={doc} numPages={v.numPages} onJumpToPage={(p) => v.setPage(p)} onClose={() => setOcrOpen(false)} />
        )}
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
          {v.signatures.length === 0 && <p className="marge-empty">Aucune signature — dessine-la ci-dessous.</p>}
        </div>
        <SignPad v={v} />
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
              <button className="db-btn" title="Télécharger le PDF actuel" onClick={() => downloadBlob(doc.data, `${safeName(doc.title)}.pdf`)}>
                ⬇ PDF
              </button>
            </div>
          </div>
        ) : (
          v.numPages > 0 && <p className="marge-empty marge-form-empty">Pas de champs de formulaire — remplis visuellement avec l'outil Texte (touche 6).</p>
        )}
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
        <div className="marge-side-label">Annotations ({v.annots.length + v.pageNotes.length})</div>
        <div className="marge-annots-actions">
          <button className="db-btn" title="Exporter les annotations + notes de page en JSON" onClick={exportJson}>
            ⬇ JSON
          </button>
          <button className="db-btn" title="Importer un export JSON (snapshot automatique avant import)" onClick={() => jsonRef.current?.click()}>
            ⬆ JSON
          </button>
          <button className="db-btn" title="Exporter le PDF avec les annotations incrustées (accents FR conservés)" onClick={() => void exportFlat()}>
            ⬇ PDF annoté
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
        <div className="marge-side-label">Pages</div>
        <div className="marge-thumbs">
          {Array.from({ length: v.numPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              className={`marge-thumb${p === v.page ? ' on' : ''}`}
              onClick={() => v.gotoPage(p)}
              title={`Page ${p}`}
            >
              <DocThumb doc={doc} page={p} width={64} />
              <span className="marge-muted">{p}</span>
            </button>
          ))}
        </div>
      </div>
    </>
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

  const pos = (e: ReactMouseEvent): { x: number; y: number } => {
    const r = cvRef.current?.getBoundingClientRect()
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
  }

  const onDown = (e: ReactMouseEvent): void => {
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

  const onMove = (e: ReactMouseEvent): void => {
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
        onMouseDown={onDown}
        onMouseMove={onMove}
        onMouseUp={onUp}
        onMouseLeave={onUp}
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
