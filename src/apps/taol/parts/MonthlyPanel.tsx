import { useEffect, useMemo, useRef, useState } from 'react'
import { useDismiss } from '../../../shared/useDismiss'
import { indexToCol, keyOf, usedRange, type Sheet } from '../logic'
import { aggregateMonthly, colLabel, fmtMoney, parseAmount, parseFrDate, type MonthAgg } from '../monthly'

interface Props {
  sheet: Sheet
  onClose: () => void
}

export default function MonthlyPanel({ sheet, onClose }: Props): JSX.Element {
  const used = usedRange(sheet)
  const cols = Array.from({ length: used.maxC + 1 }, (_, c) => c)
  const [dateCol, setDateCol] = useState(0)
  const [amountCol, setAmountCol] = useState(Math.min(1, used.maxC))
  const [monthKey, setMonthKey] = useState<string | null>(null)
  const chartRef = useRef<HTMLDivElement>(null)
  useDismiss('taol-monthly', true, onClose)

  const result = useMemo(() => aggregateMonthly(sheet, dateCol, amountCol), [sheet, dateCol, amountCol])
  const selected: MonthAgg | null = result.months.find((m) => m.key === monthKey) ?? null

  useEffect(() => {
    let alive = true
    const el = chartRef.current
    if (!el) return
    el.replaceChildren()
    if (!result.months.length) return
    void import('@observablehq/plot').then((Plot) => {
      if (!alive || !chartRef.current) return
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0d9488'
      const plot = Plot.plot({
        width: Math.max(320, el.clientWidth || 480),
        height: 240,
        marginBottom: 44,
        x: { label: null, tickRotate: -30 },
        y: { label: 'Total (€)', grid: true },
        marks: [
          Plot.barY(result.months, {
            x: (d: MonthAgg) => d.label,
            y: 'total',
            fill: accent,
            title: (d: MonthAgg) => `${d.label} : ${fmtMoney(d.total)} (${d.rows.length} lignes)`,
            ariaLabel: (d: MonthAgg) => d.label
          }),
          Plot.ruleY([0])
        ]
      })
      plot.addEventListener('click', (ev: Event) => {
        const g = (ev.target as Element | null)?.closest?.('[aria-label]')
        const label = g?.getAttribute('aria-label')
        const hit = result.months.find((m) => m.label === label)
        if (hit) setMonthKey(hit.key)
      })
      chartRef.current!.replaceChildren(plot)
    }).catch(() => {
      if (alive && chartRef.current) chartRef.current.textContent = 'Graphique indisponible dans ce navigateur.'
    })
    return () => {
      alive = false
    }
  }, [result])

  return (
    <div className="tl-pop tl-monthly" data-pop="taol-monthly" role="dialog" aria-modal="false" aria-label="Graphique mensuel">
      <div className="tl-monthly-head">
        <strong>📊 Totaux mensuels</strong>
        <button type="button" className="db-btn" aria-label="Fermer le panneau mensuel" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="tl-monthly-controls">
        <label className="tl-field">
          <span>Colonne de dates</span>
          <select aria-label="Colonne de dates" value={dateCol} onChange={(e) => setDateCol(Number(e.target.value))}>
            {cols.map((c) => (
              <option key={c} value={c}>
                {indexToCol(c)} — {colLabel(sheet, c)}
              </option>
            ))}
          </select>
        </label>
        <label className="tl-field">
          <span>Colonne de montants</span>
          <select aria-label="Colonne de montants" value={amountCol} onChange={(e) => setAmountCol(Number(e.target.value))}>
            {cols.map((c) => (
              <option key={c} value={c}>
                {indexToCol(c)} — {colLabel(sheet, c)}
              </option>
            ))}
          </select>
        </label>
        {monthKey && (
          <button type="button" className="db-btn" onClick={() => setMonthKey(null)}>
            ✕ Effacer le filtre
          </button>
        )}
      </div>
      {result.months.length === 0 && <p className="tl-muted">Aucune ligne exploitable : vérifie les formats de dates (JJ/MM/AAAA ou AAAA-MM-JJ) et de montants.</p>}
      <div ref={chartRef} className="tl-monthly-chart" role="img" aria-label={`Barres des totaux mensuels de ${result.amountColLabel} par mois`} />
      {result.months.length > 0 && (
        <ul className="tl-monthly-list" aria-label="Choisir un mois">
          {result.months.map((m) => (
            <li key={m.key}>
              <button type="button" className={`tl-month-btn${monthKey === m.key ? ' active' : ''}`} aria-pressed={monthKey === m.key} onClick={() => setMonthKey(monthKey === m.key ? null : m.key)}>
                {m.label} — {fmtMoney(m.total)} ({m.rows.length} ligne{m.rows.length > 1 ? 's' : ''})
              </button>
            </li>
          ))}
        </ul>
      )}
      {result.ignored.length > 0 && (
        <p className="tl-muted">
          {result.ignored.length} ligne{result.ignored.length > 1 ? 's' : ''} ignorée{result.ignored.length > 1 ? 's' : ''} ({result.ignored.slice(0, 5).map((i) => `ligne ${i.row + 1} : ${i.reason}`).join(', ')}
          {result.ignored.length > 5 ? '…' : ''})
        </p>
      )}
      {selected && (
        <table className="tl-monthly-rows" aria-label={`Lignes de ${selected.label}`}>
          <caption>
            {selected.rows.length} ligne{selected.rows.length > 1 ? 's' : ''} — {selected.label} — total {fmtMoney(selected.total)}
          </caption>
          <thead>
            <tr>
              <th>Ligne</th>
              <th>{result.dateColLabel}</th>
              <th>{result.amountColLabel}</th>
            </tr>
          </thead>
          <tbody>
            {selected.rows.map((r) => (
              <tr key={r}>
                <td>{r + 1}</td>
                <td>{parseFrDate(sheet.cells[keyOf(dateCol, r)]?.v) ? new Date(parseFrDate(sheet.cells[keyOf(dateCol, r)]?.v)!).toLocaleDateString('fr-FR') : '—'}</td>
                <td>{(() => { const a = parseAmount(sheet.cells[keyOf(amountCol, r)]?.v); return a === null ? '—' : fmtMoney(a) })()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="tl-muted">Tri chronologique, mois à cheval sur une année gérés, montants négatifs pris en compte.</p>
    </div>
  )
}
