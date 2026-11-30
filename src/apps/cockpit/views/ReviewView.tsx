import { useState } from 'react'
import type { CkCtx } from '../CockpitApp'
import {
  addDaysKey,
  dayKey,
  energyByDay,
  estVsActual,
  focusByDay,
  fmt,
  goalProgress,
  heatLevel,
  heatmapDays,
  interruptionsByDay,
  pareto,
  reviewMarkdown,
  reviewSummary,
  weekDaysOf,
  weekStartOf,
  weekTrendOf
} from '../logic'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import type { CkSession } from '../store'

const dayLabel = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })

const weekLabel = (ws: string): string => new Date(`${ws}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

function SessionEditor({ s, ctx, onClose }: { s: CkSession; ctx: CkCtx; onClose: () => void }): JSX.Element {
  const [label, setLabel] = useState(s.label)
  const [min, setMin] = useState(Math.round(s.actualSec / 60))
  const [energy, setEnergy] = useState(s.energy ?? 0)
  useDismiss('ck-sess', true, onClose)
  return (
    <div className="ck-pop-backdrop">
      <div className="ck-pop" data-pop="ck-sess" role="dialog" aria-label="Édition de la session">
        <h3>✏️ Session</h3>
        <input className="ck-input" aria-label="Libellé de la session" value={label} onChange={(e) => setLabel(e.target.value)} />
        <div className="ck-edit-grid">
          <label>
            Durée (min)
            <input aria-label="Durée en minutes" type="number" min={0} max={999} value={min} onChange={(e) => setMin(Number(e.target.value))} />
          </label>
          <label>
            Énergie
            <select aria-label="Énergie de la session" value={energy} onChange={(e) => setEnergy(Number(e.target.value))}>
              <option value={0}>—</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}/5
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ck-pop-actions">
          <button type="button" className="ck-btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="ck-btn danger"
            aria-label="Supprimer la session"
            onClick={async () => {
              await ctx.delSess(s.id)
              onClose()
            }}
          >
            🗑 Supprimer
          </button>
          <button
            type="button"
            className="ck-btn primary"
            aria-label="Enregistrer la session"
            onClick={async () => {
              await ctx.putSess({ ...s, label, actualSec: Math.max(0, Math.round(min)) * 60, energy: energy || null })
              notify('Session corrigée')
              onClose()
            }}
          >
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ReviewView({ ctx }: { ctx: CkCtx }): JSX.Element {
  const [editSess, setEditSess] = useState<string | null>(null)
  const [weekOffset, setWeekOffset] = useState(0)

  const todayWs = weekStartOf()
  const ws = addDaysKey(todayWs, -7 * weekOffset)
  const days = weekDaysOf(ws)

  const fb = focusByDay(ctx.sessions, days)
  const max = Math.max(1, ...fb.map((d) => d.min))
  const weekMin = fb.reduce((a, d) => a + d.min, 0)
  const weekSessions = ctx.sessions.filter((s) => days.includes(dayKey(new Date(s.at))))
  const doneWeek = ctx.tasks.filter((t) => t.doneAt && days.includes(dayKey(new Date(t.doneAt))))
  const eva = estVsActual(doneWeek, weekSessions)
  const eb = energyByDay(ctx.sessions, days)
  const ib = interruptionsByDay(ctx.sessions, days)
  const p = pareto(doneWeek)
  const lines = reviewSummary({ weekMin, est: eva.est, act: eva.act, paretoRows: p.length, totalDone: doneWeek.length })
  const recent = [...ctx.sessions].sort((a, b) => b.at - a.at).slice(0, 12)
  const trend = weekTrendOf(ctx.sessions, ws)
  const gp = goalProgress(ctx.goals, ctx.tasks, ws)
  const editSession = ctx.sessions.find((s) => s.id === editSess)

  const hm = heatmapDays(ctx.sessions, ctx.today, 365)
  const hmMax = Math.max(1, ...hm.map((d) => d.min))

  return (
    <div className="ck-review">
      <div className="ck-review-nav">
        <button type="button" className="ck-btn ghost" aria-label="Semaine précédente" onClick={() => setWeekOffset((o) => o + 1)}>
          ‹ Précédente
        </button>
        <span className="ck-review-week" aria-live="polite">
          Semaine du {weekLabel(ws)}
          {weekOffset > 0 && ` (il y a ${weekOffset} sem.)`}
        </span>
        {weekOffset > 0 && (
          <button type="button" className="ck-btn primary" aria-label="Revenir à la semaine courante" onClick={() => setWeekOffset(0)}>
            Semaine courante
          </button>
        )}
        <button type="button" className="ck-btn ghost" aria-label="Semaine suivante" disabled={weekOffset === 0} onClick={() => setWeekOffset((o) => Math.max(0, o - 1))}>
          Suivante ›
        </button>
      </div>

      <section className="ck-card">
        <h3 className="ck-card-title">
          📊 Focus sur 7 jours
          {trend.pct !== null && (
            <span className={`ck-trend ${trend.pct >= 0 ? 'up' : 'down'}`}>
              {trend.pct > 0 ? '▲' : trend.pct < 0 ? '▼' : '►'} {Math.abs(trend.pct)} % vs sem. préc.
            </span>
          )}
        </h3>
        <div className="ck-bars">
          {fb.map((d) => (
            <div key={d.day} className="ck-bar-col">
              <span className="ck-bar-val">{d.min > 0 ? `${Math.round(d.min)}` : ''}</span>
              <div className="ck-bar-track">
                <div className={`ck-bar${d.day === ctx.today ? ' today' : ''}`} style={{ height: `${Math.max(2, (d.min / max) * 100)}%` }} />
              </div>
              <span className="ck-bar-label">{dayLabel(d.day)}</span>
            </div>
          ))}
        </div>
        <div className="ck-energy-row">
          {eb.map((d) => (
            <div key={d.day} className="ck-energy-cell" title={`${dayLabel(d.day)} : énergie ${d.avg ?? '—'}/5`}>
              <span className="ck-energy-dot" data-e={d.avg ?? 0} />
              <span>{d.avg !== null ? d.avg.toFixed(1) : '—'}</span>
            </div>
          ))}
        </div>
        <div className="ck-energy-row">
          {ib.map((d) => (
            <div key={d.day} className="ck-energy-cell" title={`${dayLabel(d.day)} : ${d.n} interruption(s)`}>
              <span className="ck-int-dot">{d.n > 0 ? '😵' : ''}</span>
              <span>{d.n > 0 ? d.n : '—'}</span>
            </div>
          ))}
        </div>
        <p className="ck-hint">Ligne du haut : énergie moyenne notée après chaque focus. Ligne du bas : interruptions notées (😵).</p>
      </section>

      <section className="ck-card">
        <h3 className="ck-card-title">🔥 Focus sur 12 mois glissants (intensité = min de focus)</h3>
        <div className="ck-heatmap" aria-label="Heatmap annuelle du focus">
          {hm.map((d) => (
            <span key={d.day} className="ck-heat" data-l={heatLevel(d.min, hmMax)} title={`${d.day} : ${Math.round(d.min)} min`} />
          ))}
        </div>
        <div className="ck-heat-legend" aria-hidden>
          <span>moins</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className="ck-heat" data-l={l} />
          ))}
          <span>plus</span>
        </div>
      </section>

      <section className="ck-card">
        <h3 className="ck-card-title">🎯 Objectifs de la semaine du {weekLabel(ws)}</h3>
        <ul className="ck-goals">
          {gp.map((g) => (
            <li key={g.id} className="ck-goal-row">
              <span className="ck-pareto-title">{g.label}</span>
              <span className="ck-pareto-bar">
                <span style={{ width: `${g.pct * 100}%` }} />
              </span>
              <span className="ck-pareto-val">{g.total ? `${g.done}/${g.total} tâches` : 'aucune tâche liée'}</span>
            </li>
          ))}
          {gp.length === 0 && <li className="ck-hint">1 à 3 objectifs pour la semaine, puis lie-les aux tâches dans l’éditeur de carte 🎯.</li>}
        </ul>
      </section>

      <div className="ck-review-grid">
        <section className="ck-card">
          <h3 className="ck-card-title">⚖️ Prévu vs réel (semaine affichée)</h3>
          <div className="ck-vs">
            <div>
              <span className="ck-vs-num">{eva.est}</span>
              <span className="ck-vs-label">min prévus (tâches terminées)</span>
            </div>
            <div>
              <span className="ck-vs-num">{eva.act}</span>
              <span className="ck-vs-label">min réelles de focus</span>
            </div>
          </div>
        </section>

        <section className="ck-card">
          <h3 className="ck-card-title">📐 Pareto (tâches terminées de la semaine)</h3>
          {p.length === 0 && <p className="ck-hint">Termine des tâches avec une valeur ★ pour voir lesquelles portent 80 % du résultat.</p>}
          <ul className="ck-pareto">
            {p.map((r) => (
              <li key={r.id}>
                <span className="ck-pareto-title">{r.title}</span>
                <span className="ck-pareto-bar">
                  <span style={{ width: `${r.cum * 100}%` }} />
                </span>
                <span className="ck-pareto-val">
                  ★{r.value} · {Math.round(r.cum * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="ck-card">
        <div className="ck-card-head-row">
          <h3 className="ck-card-title">🧾 Bilan de la semaine</h3>
          <button
            type="button"
            className="ck-btn ghost"
            aria-label="Copier la revue en Markdown"
            onClick={() => {
              const md = reviewMarkdown({ weekStart: ws, days, fb, eb, ib, eva, paretoRows: p, lines, trend })
              if (navigator.clipboard?.writeText) {
                navigator.clipboard
                  .writeText(md)
                  .then(() => notify('Revue copiée en Markdown 📄'))
                  .catch(() => notify('Copie impossible (presse-papiers)'))
              } else {
                notify('Presse-papiers indisponible dans cet environnement')
              }
            }}
          >
            📄 Copier la revue en Markdown
          </button>
        </div>
        <ul className="ck-review-lines">
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </section>

      <section className="ck-card">
        <h3 className="ck-card-title">🕘 Historique des sessions (clic ✏️ pour corriger)</h3>
        {recent.length === 0 && <p className="ck-hint">Aucune session pour l’instant — lance un minuteur dans « Aujourd’hui ».</p>}
        <ul className="ck-sess">
          {recent.map((s) => (
            <li key={s.id}>
              <span className={`ck-sess-kind ${s.kind}`}>{s.kind === 'focus' ? '🍅' : s.kind === 'pause' ? '☕' : s.kind === 'interrupt' ? '😵' : '⏱'}</span>
              <span className="ck-sess-label">{s.label}</span>
              <span className="ck-sess-meta">
                {new Date(s.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · {fmt(s.actualSec)}
                {s.energy ? ` · ⚡${s.energy}` : ''}
              </span>
              <button type="button" className="ck-mini" aria-label={`Modifier la session ${s.label}`} onClick={() => setEditSess(s.id)}>
                ✏️
              </button>
            </li>
          ))}
        </ul>
      </section>

      {editSession && <SessionEditor s={editSession} ctx={ctx} onClose={() => setEditSess(null)} />}
    </div>
  )
}
