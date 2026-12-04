import { useMemo, useState } from 'react'
import { notify } from '../../../shared/notify'
import { ageOf, criticalStreak, dayKey, deltaPct, dueReminders, fmtKg, measureAlert, relDate, upcoming, weightTrend, type WeightPoint } from '../logic'
import { del, put, uid, type SrCheck, type SrReminder } from '../store'
import type { SrData } from '../data'

interface Props {
  data: SrData
  reload: () => Promise<void>
  onOpenAnimal: (id: string) => void
  onNewAnimal: () => void
  onGoView: (v: 'animaux' | 'suivi' | 'sante') => void
  onGoSignals: () => void
}

export default function AujourdhuiView({ data, reload, onOpenAnimal, onGoView, onNewAnimal, onGoSignals }: Props): JSX.Element {
  const now = Date.now()
  const today = dayKey(new Date(now))
  const [, force] = useState(0)
  const bump = (): void => force((n) => n + 1)

  const weightMeasuresOf = (animalId: string): WeightPoint[] =>
    data.measures
      .filter((m) => m.animalId === animalId && m.kind === 'poids')
      .sort((a, b) => a.at - b.at)
      .map((m) => ({ at: m.at, value: m.value }))

  const alerts = useMemo(() => {
    const out: { animalId: string; name: string; pct: number; kind: string }[] = []
    for (const a of data.animals) {
      const pts = weightMeasuresOf(a.id)
      if (!pts.length || !a.refWeight) continue
      const last = pts[pts.length - 1]
      const prev = pts.length > 1 ? pts[pts.length - 2] : undefined
      const al = measureAlert(last.value, a.refWeight, a.alertConfig, prev, pts)
      if (al) out.push({ animalId: a.id, name: a.name, pct: Math.round(al.pct), kind: al.kind === 'sudden' ? 'brutale' : 'cumulée' })
    }
    return out
  }, [data])

  const criticalBanners = useMemo(() => {
    const out: { animalId: string | null; name: string; label: string; streak: number }[] = []
    for (const item of data.checkItems.filter((i) => i.critical)) {
      const animal = data.animals.find((a) => a.id === item.animalId)
      if (item.animalId && !animal) continue
      const relevant = data.checks.filter((c) => (item.animalId ? c.animalId === item.animalId : true))
      const s = criticalStreak(relevant, item.id, now)
      if (s >= 2) out.push({ animalId: item.animalId, name: animal?.name ?? 'Général', label: item.label, streak: s })
    }
    return out
  }, [data, now])

  const dueSoon = useMemo(() => upcoming(data.schedules, now, 15), [data, now])
  const dueRems = useMemo(() => dueReminders(data.reminders, now, 24 * 3600000), [data, now])

  const toggleCheck = async (animalId: string, itemId: string, val: boolean): Promise<void> => {
    const existing = data.checks.find((c) => c.animalId === animalId && c.day === today)
    const results = { ...(existing?.results ?? {}), [itemId]: val }
    const row: SrCheck = existing
      ? { ...existing, results }
      : { id: uid(), animalId, day: today, template: 'mix', results }
    await put<SrCheck>('checks', row)
    await reload()
    bump()
  }

  const doneReminder = async (id: string): Promise<void> => {
    await del('reminders', id)
    await reload()
    bump()
    notify('Rappel marqué comme fait ✅')
  }

  const lastEvents = useMemo(() => {
    const evs: { at: number; label: string; animalId: string; kind: string }[] = [
      ...data.measures.map((m) => ({ at: m.at, label: `⚖️ ${m.kind} : ${m.value}${m.kind === 'poids' ? ' kg' : ''}`, animalId: m.animalId, kind: 'mesure' })),
      ...data.journals.map((j) => ({ at: j.at, label: `📝 ${j.text.slice(0, 60)}`, animalId: j.animalId, kind: 'journal' })),
      ...data.medEvents.map((e) => ({ at: e.at, label: `🩺 ${e.motive || e.kind}`, animalId: e.animalId, kind: e.kind }))
    ]
    return evs.sort((a, b) => b.at - a.at).slice(0, 5)
  }, [data])

  const nameOf = (id: string): string => data.animals.find((a) => a.id === id)?.name ?? ''

  return (
    <div className="sr-view">
      <header className="sr-view-head">
        <h1 className="sr-view-title">
          <span aria-hidden>⭐</span> Aujourd’hui
        </h1>
        <p className="sr-view-sub">Ce qui demande une action, ce qui arrive, et comment vont tes compagnons.</p>
      </header>

      {alerts.length > 0 &&
        alerts.map((a) => (
          <button
            key={a.animalId}
            type="button"
            className="sr-banner red sr-banner-btn"
            aria-label={`Alerte poids pour ${a.name} : perte ${Math.abs(a.pct)} pourcent ${a.kind} — voir les signaux « quand appeler »`}
            onClick={() => onGoSignals()}
          >
            🚨 <b>{a.name}</b> : perte de poids {a.kind} de {Math.abs(a.pct)} % — appeler le soigneur (voir « quand appeler » →)
          </button>
        ))}
      {criticalBanners.map((c, i) => (
        <button
          key={i}
          type="button"
          className="sr-banner amber sr-banner-btn"
          aria-label={`Point critique ${c.label} décoché ${c.streak} jours de suite${c.animalId ? ` pour ${c.name}` : ''}`}
          onClick={() => (c.animalId ? onOpenAnimal(c.animalId) : onGoView('suivi'))}
        >
          ⚠️ Point critique « {c.label} » décoché {c.streak} jours de suite{c.animalId ? ` — ${c.name}` : ''} — voir « quand appeler »
        </button>
      ))}
      {dueSoon.slice(0, 3).map((s) => (
        <button
          key={s.id}
          type="button"
          className="sr-banner amber sr-banner-btn"
          aria-label={`Échéance ${s.label} dans ${s.inDays} jours pour ${nameOf(s.animalId)}`}
          onClick={() => onOpenAnimal(s.animalId)}
        >
          📅 {s.label} — {nameOf(s.animalId)} — dans {s.inDays} j
        </button>
      ))}

      {data.animals.length === 0 ? (
        <div className="sr-empty">
          <p className="sr-empty-big" aria-hidden>🐾</p>
          <p>Bienvenue ! Crée ton premier compagnon (moins d’une minute) pour remplir ce tableau de bord.</p>
          <button type="button" className="sr-btn primary" aria-label="Créer le premier compagnon" onClick={onNewAnimal}>
            + Créer un compagnon
          </button>
        </div>
      ) : (
        <>
          <section aria-label="Tes compagnons" className="sr-cards">
            {data.animals.map((a) => {
              const pts = weightMeasuresOf(a.id)
              const last = pts[pts.length - 1]
              const trend = weightTrend(pts, 30, now)
              const d = last && a.refWeight ? deltaPct(last.value, a.refWeight) : null
              const next = upcoming(data.schedules.filter((s) => s.animalId === a.id), now, 15)[0]
              const al = alerts.find((x) => x.animalId === a.id)
              return (
                <button
                  key={a.id}
                  type="button"
                  className="sr-card sr-animal-card"
                  aria-label={`Fiche de ${a.name}`}
                  onClick={() => onOpenAnimal(a.id)}
                >
                  {a.photo ? <img src={a.photo} alt="" className="sr-card-ph" /> : <span className="sr-card-ph sr-card-ph-txt" aria-hidden>🐾</span>}
                  <span className="sr-card-name">
                    {a.name}
                    {al && <span className="sr-badge-red" aria-label="alerte">⚠</span>}
                  </span>
                  <span className="sr-card-sub">
                    {a.species}
                    {a.birth ? ` · ${ageOf(a.birth, now)}` : ''}
                  </span>
                  <span className="sr-card-weight">
                    {last ? fmtKg(last.value) : '—'}
                    {last && (
                      <span className={`sr-trend sr-trend-${trend}`} aria-label={`tendance ${trend}`}>
                        {trend === 'up' ? '↗' : trend === 'down' ? '↘' : '→'}
                      </span>
                    )}
                  </span>
                  {d !== null && <span className={`sr-card-delta${d < 0 ? ' neg' : ''}`}>{d > 0 ? '+' : ''}{Math.round(d)} % vs réf.</span>}
                  {next && <span className="sr-card-next">📅 {next.label} dans {next.inDays} j</span>}
                </button>
              )
            })}
          </section>

          <section className="sr-card" aria-label="À faire aujourd’hui">
            <h2 className="sr-h2">À faire aujourd’hui</h2>
            {data.animals.map((a) => {
              const items = data.checkItems.filter((i) => i.animalId === null || i.animalId === a.id)
              const todayCheck = data.checks.find((c) => c.animalId === a.id && c.day === today)
              const weighing = data.schedules.find((s) => s.animalId === a.id && s.kind === 'pesée' && s.nextAt <= now + DAY_END)
              if (!items.length && !weighing) return null
              return (
                <div key={a.id} className="sr-todo-animal">
                  <strong>{a.name}</strong>
                  {weighing && (
                    <button type="button" className="sr-btn" aria-label={`Peser ${a.name} maintenant`} onClick={() => onGoView('suivi')}>
                      ⚖️ Pesée prévue aujourd’hui → peser
                    </button>
                  )}
                  {items.map((it) => (
                    <label key={it.id} className={`sr-check${it.critical ? ' critical' : ''}`}>
                      <input
                        type="checkbox"
                        aria-label={`${it.label} pour ${a.name}`}
                        checked={todayCheck?.results[it.id] ?? false}
                        onChange={(e) => void toggleCheck(a.id, it.id, e.target.checked)}
                      />
                      {it.label}
                      {it.critical && <span aria-hidden> ⚠</span>}
                    </label>
                  ))}
                </div>
              )
            })}
            {dueRems.map((r) => (
              <label key={r.id} className="sr-check">
                <input type="checkbox" aria-label={`Rappel fait : ${r.message}`} checked={false} onChange={() => void doneReminder(r.id)} />
                🔔 {r.message} ({nameOf(r.animalId ?? '')})
              </label>
            ))}
            {data.animals.every((a) => !data.checkItems.some((i) => i.animalId === null || i.animalId === a.id)) && dueRems.length === 0 && (
              <p className="sr-hint">Rien à cocher aujourd’hui ✅</p>
            )}
          </section>

          <section className="sr-card" aria-label="Échéancier à venir">
            <h2 className="sr-h2">Échéancier (15 jours)</h2>
            {dueSoon.length === 0 && <p className="sr-hint">Aucune échéance à venir.</p>}
            <ul className="sr-list">
              {dueSoon.slice(0, 5).map((s) => (
                <li key={s.id}>
                  <button type="button" className="sr-link" aria-label={`Ouvrir la fiche de ${nameOf(s.animalId)} pour ${s.label}`} onClick={() => onOpenAnimal(s.animalId)}>
                    📅 {s.label} — {nameOf(s.animalId)}
                  </button>
                  <span className="sr-hint">dans {s.inDays} j ({relDate(s.nextAt, now)})</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="sr-card" aria-label="Derniers événements">
            <h2 className="sr-h2">Derniers événements</h2>
            {lastEvents.length === 0 && <p className="sr-hint">Aucun événement pour l’instant.</p>}
            <ul className="sr-list">
              {lastEvents.map((e, i) => (
                <li key={i}>
                  {e.label} <span className="sr-hint">— {nameOf(e.animalId)} · {relDate(e.at, now)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}

const DAY_END = 36 * 3600000
