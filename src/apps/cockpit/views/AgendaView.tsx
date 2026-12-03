import { useMemo, useState } from 'react'
import { Download, Plus } from 'lucide-react'
import type { CkCtx } from '../CockpitApp'
import type { CkEvent } from '../store'
import { uid } from '../store'
import {
  MONTH_LABELS, WEEK_LABELS, addDays, addMonths, dayKeyOf, eventsOn, groupByDay, monthGrid,
  tasksDueOn, toIcs, weekOf, type TaskDueLike
} from '../agendaLogic'
import { notify } from '../../../shared/notify'

type Granularity = 'month' | 'week'

interface EventForm {
  id: string | null
  title: string
  date: string
  allDay: boolean
  startTime: string
  endTime: string
  note: string
  reminderMin: string
}

const emptyForm = (date: string): EventForm => ({
  id: null, title: '', date, allDay: true, startTime: '09:00', endTime: '10:00', note: '', reminderMin: '15'
})

export default function AgendaView({ ctx }: { ctx: CkCtx }): JSX.Element {
  const today = dayKeyOf(new Date())
  const now = new Date()
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [gran, setGran] = useState<Granularity>('month')
  const [selected, setSelected] = useState(today)
  const [form, setForm] = useState<EventForm | null>(null)

  const events = ctx.events
  const byDayEvents = useMemo(() => groupByDay<CkEvent>(events, (e) => e.start), [events])
  const byDayTasks = useMemo(() => groupByDay<TaskDueLike>(ctx.tasks, (t) => t.due), [ctx.tasks])

  const cells = gran === 'month' ? monthGrid(cursor.y, cursor.m) : weekOf(selected)
  const selEvents = eventsOn(events, selected).sort((a, b) => a.start.localeCompare(b.start))
  const selTasks = tasksDueOn(ctx.tasks as TaskDueLike[], selected)

  const openNew = (date: string) => setForm(emptyForm(date))
  const openEdit = (e: CkEvent) => {
    const start = new Date(e.start)
    const end = e.end ? new Date(e.end) : null
    setForm({
      id: e.id,
      title: e.title,
      date: dayKeyOf(start),
      allDay: e.allDay,
      startTime: `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`,
      endTime: end ? `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}` : '10:00',
      note: e.note ?? '',
      reminderMin: String(e.reminderMin ?? 15)
    })
  }

  const saveForm = async (): Promise<void> => {
    if (!form) return
    if (!form.title.trim()) { notify('Titre de l’événement requis'); return }
    const [h1, m1] = form.startTime.split(':').map(Number)
    const [h2, m2] = form.endTime.split(':').map(Number)
    const start = new Date(form.date + 'T00:00:00')
    start.setHours(form.allDay ? 0 : h1, form.allDay ? 0 : m1, 0, 0)
    let end: Date | null = null
    if (!form.allDay) {
      end = new Date(form.date + 'T00:00:00')
      end.setHours(h2, m2, 0, 0)
      if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 3600_000)
    }
    const ev: CkEvent = {
      id: form.id ?? uid(),
      title: form.title.trim(),
      start: start.toISOString(),
      end: end ? end.toISOString() : null,
      allDay: form.allDay,
      note: form.note.trim(),
      reminderMin: form.allDay ? Number(form.reminderMin) : Number(form.reminderMin),
      createdAt: Date.now()
    }
    await ctx.saveEvent(ev)
    setForm(null)
    notify(form.id ? 'Événement modifié' : 'Événement ajouté')
  }

  const exportIcs = (): void => {
    const ics = toIcs(events, ctx.tasks, 'Cockpit')
    const blob = new Blob([ics], { type: 'text/calendar' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cockpit-agenda-${today}.ics`
    a.click()
    URL.revokeObjectURL(url)
    notify('Export .ics téléchargé')
  }

  const nav = (dir: number): void => {
    if (gran === 'month') setCursor((c) => addMonths(c.y, c.m, dir))
    else setSelected((s) => addDays(s, dir * 7))
  }

  return (
    <div className="ck-agenda">
      <div className="ck-agenda-head">
        <div className="ck-agenda-nav">
          <button type="button" className="ck-agenda-btn" aria-label="Précédent" onClick={() => nav(-1)}>‹</button>
          <button type="button" className="ck-agenda-btn" aria-label="Suivant" onClick={() => nav(1)}>›</button>
          <button type="button" className="ck-agenda-btn" onClick={() => { setCursor({ y: now.getFullYear(), m: now.getMonth() }); setSelected(today) }}>Aujourd’hui</button>
        </div>
        <h3 className="ck-agenda-title" aria-live="polite">
          {gran === 'month' ? `${MONTH_LABELS[cursor.m]} ${cursor.y}` : `Semaine du ${selected}`}
        </h3>
        <div className="ck-agenda-tools">
          <div className="ck-agenda-seg" role="group" aria-label="Granularité">
            <button type="button" className={gran === 'month' ? 'active' : ''} aria-pressed={gran === 'month'} onClick={() => setGran('month')}>Mois</button>
            <button type="button" className={gran === 'week' ? 'active' : ''} aria-pressed={gran === 'week'} onClick={() => setGran('week')}>Semaine</button>
          </div>
          <button type="button" className="ck-agenda-btn" onClick={() => openNew(selected)}><Plus size={14} aria-hidden /> Événement</button>
          <button type="button" className="ck-agenda-btn" onClick={exportIcs} title="Exporter au format .ics"><Download size={14} aria-hidden /> .ics</button>
        </div>
      </div>
      {gran === 'month' && <div className="ck-agenda-weekdays">{WEEK_LABELS.map((w) => <span key={w}>{w}</span>)}</div>}
      <div className={`ck-agenda-grid ck-agenda-${gran}`}>
        {cells.map((key) => {
          const inMonth = gran === 'week' || key.slice(0, 7) === `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`
          const evs = byDayEvents.get(key) ?? []
          const tks = byDayTasks.get(key) ?? []
          return (
            <button key={key} type="button"
              className={`ck-agenda-cell${key === today ? ' today' : ''}${key === selected ? ' selected' : ''}${inMonth ? '' : ' out'}`}
              onClick={() => { setSelected(key); if (gran === 'month' && !inMonth) { const [y, m] = key.slice(0, 7).split('-').map(Number); setCursor({ y, m: m - 1 }) } }}>
              <span className="ck-agenda-daynum">{Number(key.slice(8, 10))}</span>
              <span className="ck-agenda-dots" aria-hidden>
                {tks.slice(0, 3).map((t) => <i key={t.id} className="dot task" style={{ background: t.color || 'var(--accent)' }} />)}
                {evs.slice(0, 3).map((e) => <i key={e.id} className="dot event" />)}
                {(tks.length + evs.length) > 6 && <em>+{tks.length + evs.length - 6}</em>}
              </span>
              {gran === 'week' && <span className="ck-agenda-cell-items">
                {evs.map((e) => <span key={e.id} className="ck-agenda-chip event">{e.allDay ? '' : new Date(e.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ' '}{e.title}</span>)}
                {tks.map((t) => <span key={t.id} className="ck-agenda-chip task">Échéance : {t.title}</span>)}
              </span>}
            </button>
          )
        })}
      </div>
      <aside className="ck-agenda-day" aria-label={`Détail du ${selected}`}>
        <div className="ck-agenda-day-head">
          <h4>{new Date(selected + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h4>
          <button type="button" className="ck-agenda-btn" onClick={() => openNew(selected)}><Plus size={13} aria-hidden /> Événement</button>
        </div>
        {selEvents.length === 0 && selTasks.length === 0 && <p className="ck-agenda-empty">Rien ce jour-là.</p>}
        <ul className="ck-agenda-day-list">
          {selEvents.map((e) => (
            <li key={e.id} className="ck-agenda-day-item">
              <span className="ck-agenda-chip event">{e.allDay ? 'Toute la journée' : new Date(e.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} — {e.title}</span>
              {e.note && <small>{e.note}</small>}
              <span className="ck-agenda-item-actions">
                <button type="button" className="ck-mini" onClick={() => openEdit(e)} aria-label={`Modifier ${e.title}`}>✎</button>
                <button type="button" className="ck-mini danger" onClick={async () => { await ctx.delEvent(e.id); notify('Événement supprimé') }} aria-label={`Supprimer ${e.title}`}>✕</button>
              </span>
            </li>
          ))}
          {selTasks.map((t) => (
            <li key={t.id} className="ck-agenda-day-item">
              <label className="ck-agenda-task">
                <input type="checkbox" onChange={async (ev) => {
                  const full = ctx.tasks.find((x) => x.id === t.id)
                  if (full) await ctx.saveTask({ ...full, col: ev.target.checked ? 'done' : 'todo', doneAt: ev.target.checked ? Date.now() : null })
                }} aria-label={`Marquer « ${t.title} » faite`} />
                <span style={{ color: t.color || undefined }}>Échéance : {t.title}</span>
              </label>
            </li>
          ))}
        </ul>
      </aside>
      {form && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop ck-agenda-form" role="dialog" aria-label={form.id ? 'Modifier l’événement' : 'Nouvel événement'} data-pop="ck-event">
            <h3>{form.id ? 'Modifier l’événement' : 'Nouvel événement'}</h3>
            <label>Titre<input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label>Date<input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
            <label className="ck-agenda-allday"><input type="checkbox" checked={form.allDay} onChange={(e) => setForm({ ...form, allDay: e.target.checked })} /> Toute la journée</label>
            {!form.allDay && <div className="ck-agenda-times">
              <label>Début<input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></label>
              <label>Fin<input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></label>
            </div>}
            <label>Rappel
              <select value={form.reminderMin} onChange={(e) => setForm({ ...form, reminderMin: e.target.value })}>
                <option value="0">Aucun</option>
                <option value="5">5 min avant</option>
                <option value="15">15 min avant</option>
                <option value="30">30 min avant</option>
                <option value="60">1 h avant</option>
              </select>
            </label>
            <label>Note<textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
            <div className="ck-pop-actions">
              <button type="button" className="db-btn" onClick={() => setForm(null)}>Annuler</button>
              <button type="button" className="db-btn primary" onClick={() => void saveForm()}>{form.id ? 'Enregistrer' : 'Ajouter'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
