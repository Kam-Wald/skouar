import { useRef, useState } from 'react'
import DocThumb from './Thumb'
import { downloadBlob, parseRanges } from './logic'
import { addPageNumbers, NUM_POSITIONS, type NumPos } from './numbering'
import { extractPages, insertBlankPage, insertPagesFrom, type PageOpResult } from './pages'
import { pageToPngBlob } from './pdf'
import type { MargeDoc } from './store'

interface Props {
  doc: MargeDoc
  docs: MargeDoc[]
  onClose: () => void
  onCreated: (title: string, res: PageOpResult, src: MargeDoc) => void
}

export default function PagesManager({ doc, docs, onClose, onCreated }: Props) {
  const [order, setOrder] = useState<number[]>(() => Array.from({ length: doc.pages }, (_, i) => i + 1))
  const [removed, setRemoved] = useState<Set<number>>(new Set())
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [ranges, setRanges] = useState('')
  const [insDocId, setInsDocId] = useState('')
  const [insRanges, setInsRanges] = useState('1')
  const [insAfter, setInsAfter] = useState(1)
  const [blankAfter, setBlankAfter] = useState(1)
  const [numStart, setNumStart] = useState(1)
  const [numPos, setNumPos] = useState<NumPos>('bc')
  const [busy, setBusy] = useState(false)
  const dragFrom = useRef<number | null>(null)

  const base = doc.title.replace(/\.pdf$/i, '')
  const srcBytes = async (): Promise<Uint8Array> => new Uint8Array(await doc.data.arrayBuffer())

  const run = async (title: string, op: () => Promise<PageOpResult>): Promise<void> => {
    setBusy(true)
    try {
      onCreated(title, await op(), doc)
    } finally {
      setBusy(false)
    }
  }

  const keep = () => order.filter((p) => !removed.has(p))

  const doExtract = (): void => {
    const k = parseRanges(ranges, doc.pages)
    if (!k.length) return
    void run(`${base}-p${ranges.replace(/[^\d,-]/g, '')}`, () => srcBytes().then((b) => extractPages(b, k)))
  }

  const applyReorg = (): void => {
    const k = keep()
    if (!k.length || (k.length === doc.pages && k.every((p, i) => p === i + 1) && removed.size === 0)) return
    void run(`${base}-pages`, () => srcBytes().then((b) => extractPages(b, k)))
  }

  const rotateSel = (dir: number): void => {
    const sel = new Set(selected)
    if (!sel.size) return
    void run(`${base}-tourne`, () => srcBytes().then((b) => extractPages(b, keep(), (p) => (sel.has(p) ? dir : undefined))))
  }

  const doBlank = (): void => {
    void run(`${base}-blanche`, () => srcBytes().then((b) => insertBlankPage(b, blankAfter)))
  }

  const doInsert = (): void => {
    const other = docs.find((d) => d.id === insDocId)
    if (!other) return
    const k = parseRanges(insRanges, other.pages)
    if (!k.length) return
    void run(
      `${base}-insere`,
      () =>
        Promise.all([srcBytes(), other.data.arrayBuffer().then((b) => new Uint8Array(b))]).then(([a, b]) => insertPagesFrom(a, b, k, insAfter))
    )
  }

  const pngPage = async (p: number): Promise<void> => {
    const buf = await doc.data.arrayBuffer()
    const blob = await pageToPngBlob(buf, p, 2)
    downloadBlob(blob, `${base}-p${p}.png`)
  }

  const doNumber = (): void => {
    void run(`${base}-numerote`, () => srcBytes().then((b) => addPageNumbers(b, numStart, numPos)))
  }

  const toggleSel = (p: number): void =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(p)) n.delete(p)
      else n.add(p)
      return n
    })

  const toggleRemoved = (p: number): void =>
    setRemoved((s) => {
      const n = new Set(s)
      if (n.has(p)) n.delete(p)
      else n.add(p)
      return n
    })

  return (
    <div className="marge-pm-overlay" onClick={onClose}>
      <div className="marge-pm" onClick={(e) => e.stopPropagation()}>
        <div className="marge-pm-head">
          <strong>Pages de « {doc.title} »</strong>
          <span className="marge-muted">
            {keep().length} / {doc.pages} pages — glisse les vignettes pour réordonner, clic = sélectionner, × = retirer
          </span>
          <button className="db-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="marge-pm-grid">
          {order.map((p, i) => (
            <div
              key={p}
              className={`marge-pm-thumb${removed.has(p) ? ' off' : ''}${selected.has(p) ? ' on' : ''}`}
              draggable={!removed.has(p)}
              onDragStart={() => {
                dragFrom.current = i
              }}
              data-drop-target=""
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = dragFrom.current
                dragFrom.current = null
                if (from === null || from === i) return
                setOrder((o) => {
                  const n = [...o]
                  const [x] = n.splice(from, 1)
                  n.splice(i, 0, x)
                  return n
                })
              }}
            >
              <div className="marge-pm-thumb-in" onClick={() => toggleSel(p)} title={`Page ${p} — clic pour sélectionner`}>
                <DocThumb doc={doc} page={p} width={90} />
              </div>
              <span className="marge-pm-badge">{i + 1}</span>
              <span className="marge-pm-orig">p.{p}</span>
              <button
                className="marge-pm-del"
                title={removed.has(p) ? 'Remettre cette page' : 'Retirer cette page du nouveau document'}
                onClick={() => toggleRemoved(p)}
              >
                ×
              </button>
              <button
                className="marge-pm-png"
                title={`Exporter la page ${p} en PNG (×2)`}
                onClick={(e) => {
                  e.stopPropagation()
                  void pngPage(p)
                }}
              >
                ⬇
              </button>
            </div>
          ))}
        </div>
        <div className="marge-pm-actions">
          <div className="marge-pm-row">
            <input className="db-input marge-pm-ranges" placeholder="Pages « 1-3, 5 »" value={ranges} onChange={(e) => setRanges(e.target.value)} />
            <button className="db-btn" disabled={busy || !parseRanges(ranges, doc.pages).length} onClick={doExtract}>
              ✂ Extraire
            </button>
          </div>
          <div className="marge-pm-row">
            <button className="db-btn" disabled={busy} onClick={applyReorg} title="Ordre affiché + pages retirées → nouveau document (l'original est intact)">
              ✔ Appliquer réorg / suppressions
            </button>
            <button className="db-btn" disabled={busy || !selected.size} onClick={() => rotateSel(90)} title="Rotation définitive (dans le fichier) des pages sélectionnées">
              ⟳ +90° pour de bon
            </button>
            <button className="db-btn" disabled={busy || !selected.size} onClick={() => rotateSel(-90)} title="Rotation définitive -90° des pages sélectionnées">
              ⟲ -90° pour de bon
            </button>
          </div>
          <div className="marge-pm-row">
            <input
              className="db-input marge-pm-num marge-pm-blank-after"
              type="number"
              min={0}
              max={doc.pages}
              value={blankAfter}
              onChange={(e) => setBlankAfter(Number(e.target.value) || 0)}
              title="Numéro de page"
            />
            <button className="db-btn" disabled={busy} onClick={doBlank}>
              ⬜ Page blanche après
            </button>
          </div>
          <div className="marge-pm-row">
            <select className="db-input marge-pm-ins-doc" value={insDocId} onChange={(e) => setInsDocId(e.target.value)} title="Document source">
              <option value="">— document source —</option>
              {docs
                .filter((d) => d.id !== doc.id)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
            </select>
            <input className="db-input marge-pm-ins-ranges" placeholder="ses pages « 2-4 »" value={insRanges} onChange={(e) => setInsRanges(e.target.value)} />
            <input
              className="db-input marge-pm-num marge-pm-ins-after"
              type="number"
              min={0}
              max={doc.pages}
              value={insAfter}
              onChange={(e) => setInsAfter(Number(e.target.value) || 0)}
              title="Insérer après la page"
            />
            <button className="db-btn" disabled={busy || !insDocId || !parseRanges(insRanges, docs.find((d) => d.id === insDocId)?.pages ?? 1).length} onClick={doInsert}>
              ⬇ Insérer
            </button>
          </div>
          <div className="marge-pm-row">
            <select className="db-input marge-pm-numpos" value={numPos} onChange={(e) => setNumPos(e.target.value as NumPos)} title="Position des numéros">
              {NUM_POSITIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            <input
              className="db-input marge-pm-num marge-pm-numstart"
              type="number"
              min={1}
              value={numStart}
              onChange={(e) => setNumStart(Math.max(1, Number(e.target.value) || 1))}
              title="Numéro de la première page"
            />
            <button className="db-btn" disabled={busy} onClick={doNumber} title="Ajouter les numéros dans le fichier → nouveau document">
              № Numéroter → nouveau document
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
