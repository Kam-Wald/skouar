import type { SkridState } from '../store'

interface Props {
  state: SkridState
  setState: (fn: (s: SkridState) => SkridState) => void
}

export default function PdfOptions({ state, setState }: Props): JSX.Element {
  const p = state.pdf ?? {}
  const setPdf = (k: string, v: unknown): void => setState((s) => ({ ...s, pdf: { ...(s.pdf ?? {}), [k]: v } }))
  const setTop = (v: boolean): void => setState((s) => ({ ...s, pdfNumTop: v }))
  const setBottom = (v: boolean): void => setState((s) => ({ ...s, pdfNumBottom: v }))
  const marginVal = p.margin ?? (p.format === 'a5' ? 40 : 0)
  return (
    <div className="skrid-pop skrid-pdf-opts" data-pop="skpdf" role="dialog" aria-label="Options PDF">
      <h3 className="skrid-pop-title">Options PDF</h3>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Numéro de page en haut" checked={state.pdfNumTop ?? true} onChange={(e) => setTop(e.target.checked)} />
        Numérotation en haut
      </label>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Numéro de page en bas" checked={state.pdfNumBottom ?? true} onChange={(e) => setBottom(e.target.checked)} />
        Numérotation en bas
      </label>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Page X sur Y" checked={p.xOfY ?? false} onChange={(e) => setPdf('xOfY', e.target.checked)} />
        « Page X sur Y »
      </label>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Titre du livre en pied de page" checked={p.footerTitle ?? false} onChange={(e) => setPdf('footerTitle', e.target.checked)} />
        Titre en pied de page
      </label>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Sommaire automatique" checked={p.toc ?? false} onChange={(e) => setPdf('toc', e.target.checked)} />
        Sommaire automatique
      </label>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Saut de page entre les chapitres" checked={p.pageBreak ?? false} onChange={(e) => setPdf('pageBreak', e.target.checked)} />
        Saut de page entre chapitres
      </label>
      <label className="skrid-check">
        <input type="checkbox" aria-label="Page de garde" checked={p.titlePage ?? false} onChange={(e) => setPdf('titlePage', e.target.checked)} />
        Page de garde
      </label>
      <div className="skrid-pdf-sel-row">
        <label>
          Format
          <select className="skrid-select" aria-label="Format PDF" value={p.format ?? 'a4'} onChange={(e) => setPdf('format', e.target.value)}>
            <option value="a4">A4 portrait</option>
            <option value="a5">A5</option>
            <option value="livret">Livret 2×A5 sur A4 paysage</option>
          </select>
        </label>
        <label>
          Marges
          <select
            className="skrid-select"
            aria-label="Marges PDF"
            value={String(marginVal)}
            onChange={(e) => setPdf('margin', Number(e.target.value))}
          >
            <option value="0">Normales</option>
            <option value="30">Étroites</option>
            <option value="70">Larges</option>
          </select>
        </label>
        <label>
          Police
          <select className="skrid-select" aria-label="Police PDF" value={p.font ?? 'sans'} onChange={(e) => setPdf('font', e.target.value)}>
            <option value="sans">Sans (Helvetica)</option>
            <option value="serif">Serif (Times)</option>
            <option value="mono">Mono (Courier)</option>
          </select>
        </label>
      </div>
    </div>
  )
}
