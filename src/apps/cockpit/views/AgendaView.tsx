import { useMemo, useRef, useState } from 'react'
import { Download, Plus, Upload } from 'lucide-react'
import type { CkCtx } from '../CockpitApp'
import type { CkEvent } from '../store'
import { uid } from '../store'
import {
  MONTH_LABELS, WEEK_LABELS, addDays, addMonths, dayKeyOf, groupByDay, monthGrid,
  occurrencesOn, parseIcs, tasksDueOn, toIcs, weekOf, type TaskDueLike
} from '../agendaLogic'
import { notify } from '../../../shared/notify'

type Granularity = 'month' | 'week' | 'day'
const HOUR_H = 44
const DAY_HOURS = Array.from({ length: 24 }, (_, i) => i)

interface EventForm {
  id: string | null
  title: string
  date: string
  allDay: boolean
  startTime: string
  endTime: string
  note: string
  reminderMin: string
  recurWeekly: boolean
}

const emptyForm = (date: string): EventForm => ({
  id: null, title: '', date, allDay: true, startTime: '09:00', endTime: '10:00', note: '', reminderMin: '15', recurWeekly: false
})

export default function AgendaView({ ctx }: { ctx: CkCtx }): JSX.Element {
  const today = dayKeyOf(new Date())
  const now = new Date()
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [gran, setGran] = useState<Granularity>('month')
  const [selected, setSelected] = useState(today)
  const [form, setForm] = useState<EventForm | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ eventId: string; durationMin: number; startMin: number } | null>(null)
  const dayGridRef = useRef<HTMLDivElement>(null)

  const events = ctx.events
  const occOf = (key: string) => occurrencesOn(events, key)
  const byDayTasks = useMemo(() => groupByDay<TaskDueLike>(ctx.tasks, (t) => t.due), [ctx.tasks])

  const cells = gran === 'month' ? monthGrid(cursor.y, cursor.m) : gran === 'week' ? weekOf(selected) : [selected]
  const selOcc = occOf(selected)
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
      reminderMin: String(e.reminderMin ?? 15),
      recurWeekly: !!e.recurWeekly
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
      reminderMin: Number(form.reminderMin),
      recurWeekly: form.recurWeekly,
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

  const importIcs = async (file: File): Promise<void> => {
    const text = await file.text()
    let parsed
    try { parsed = parseIcs(text) } catch { notify('Fichier .ics illisible'); return }
    if (!parsed.length) { notify('Aucun événement trouvé dans ce .ics'); return }
    for (const p of parsed) {
      await ctx.saveEvent({ id: uid(), title: p.title, start: p.start, end: p.end, allDay: p.allDay, note: p.note, reminderMin: null, recurWeekly: false, createdAt: Date.now() })
    }
    notify(`${parsed.length} événement(s) importé(s)`)
  }

  // Drag & drop horaire (vue jour) : déplace le début de l'événement
  const onDayDrop = async (event: React.DragEvent): Promise<void> => {
    const drag = dragRef.current
    if (!drag || !dayGridRef.current) return
    event.preventDefault()
    dragRef.current = null
    const rect = dayGridRef.current.getBoundingClientRect()
    const hour = Math.max(0, Math.min(23, Math.floor((event.clientY - rect.top) / HOUR_H)))
    const base = ctx.events.find((e) => e.id === drag.eventId)
    if (!base) return
    const start = new Date(base.start)
    const durMin = drag.durationMin
    const newStart = new Date(selected + 'T00:00:00')
    newStart.setHours(hour, 0, 0, 0)
    const newEnd = new Date(newStart.getTime() + durMin * 60_000)
    await ctx.saveEvent({ ...base, start: newStart.toISOString(), end: base.allDay ? null : newEnd.toISOString() })
    notify(`Déplacé à ${String(hour).padStart(2, '0')}h00`)
  }

  const nav = (dir: number): void => {
    if (gran === 'month') setCursor((c) => addMonths(c.y, c.m, dir))
    else setSelected((s) => addDays(s, dir * (gran === 'week' ? 7 : 1)))
  }

  const dayOcc = gran === 'day' ? selOcc.filter((o) => !o.allDay) : []

  return (
    <div className="ck-agenda">
      <div className="ck-agenda-head">
        <div className="ck-agenda-nav">
          <button type="button" className="ck-agenda-btn" aria-label="Précédent" onClick={() => nav(-1)}>‹</button>
          <button type="button" className="ck-agenda-btn" aria-label="Suivant" onClick={() => nav(1)}>›</button>
          <button type="button" className="ck-agenda-btn" onClick={() => { setCursor({ y: now.getFullYear(), m: now.getMonth() }); setSelected(today) }}>Aujourd’hui</button>
        </div>
        <h3 className="ck-agenda-title" aria-live="polite">
          {gran === 'month' ? `${MONTH_LABELS[cursor.m]} ${cursor.y}` : gran === 'week' ? `Semaine du ${selected}` : new Date(selected + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </h3>
        <div className="ck-agenda-tools">
          <div className="ck-agenda-seg" role="group" aria-label="Granularité">
            {[['month', 'Mois'], ['week', 'Semaine'], ['day', 'Jour']].map(([g, label]) => (
              <button key={g} type="button" className={gran === g ? 'active' : ''} aria-pressed={gran === g} onClick={() => setGran(g as Granularity)}>{label}</button>
            ))}
          </div>
          <button type="button" className="ck-agenda-btn" onClick={() => openNew(selected)}><Plus size={14} aria-hidden /> Événement</button>
          <button type="button" className="ck-agenda-btn" onClick={exportIcs} title="Exporter au format .ics"><Download size={14} aria-hidden /> .ics</button>
          <button type="button" className="ck-agenda-btn" onClick={() => importRef.current?.click()} title="Importer un fichier .ics"><Upload size={14} aria-hidden /> Importer</button>
          <input hidden ref={importRef} type="file" accept=".ics,text/calendar" onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void importIcs(f)
          }} />
        </div>
      </div>
      {gran === 'month' && <div className="ck-agenda-weekdays">{WEEK_LABELS.map((w) => <span key={w}>{w}</span>)}</div>}
      {gran === 'day' ? (
        <div className="ck-agenda-daygrid" ref={dayGridRef}
          onDragOver={(e) => { if (dragRef.current) e.preventDefault() }}
          onDrop={(e) => void onDayDrop(e)}>
          {DAY_HOURS.map((h) => (
            <div key={h} className="ck-agenda-hour" style={{ height: HOUR_H }}>
              <span className="ck-agenda-hour-label">{String(h).padStart(2, '0')}h</span>
            </div>
          ))}
          {dayOcc.map((o) => {
            const s = new Date(o.start)
            const e = o.end ? new Date(o.end) : new Date(s.getTime() + 3600_000)
            const top = (s.getHours() + s.getMinutes() / 60) * HOUR_H
            const height = Math.max(20, ((e.getTime() - s.getTime()) / 3600_000) * HOUR_H)
            return (
              <div key={o.occId} className="ck-agenda-block" draggable
                style={{ top, height }}
                title={`${o.title} — glisser pour déplacer`}
                onDragStart={(ev) => {
                  dragRef.current = { eventId: o.eventId, durationMin: Math.round((e.getTime() - s.getTime()) / 60_000), startMin: s.getHours() * 60 + s.getMinutes() }
                  ev.dataTransfer.effectAllowed = 'move'
                }}
                onDragEnd={() => { dragRef.current = null }}
                onClick={() => { const base = events.find((x) => x.id === o.eventId); if (base) openEdit(base) }}
              >
                <strong>{o.title}</strong>
                <small>{s.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} – {e.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>
              </div>
            )
          })}
          {selOcc.filter((o) => o.allDay).map((o) => (
            <div key={o.occId} className="ck-agenda-block allday" style={{ top: 0, height: 22 }} onClick={() => { const base = events.find((x) => x.id === o.eventId); if (base) openEdit(base) }}>
              <strong>{o.title}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className={`ck-agenda-grid ck-agenda-${gran}`}>
          {cells.map((key) => {
            const inMonth = gran === 'week' || key.slice(0, 7) === `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`
            const occs = occOf(key)
            const tks = byDayTasks.get(key) ?? []
            return (
              <button key={key} type="button"
                className={`ck-agenda-cell${key === today ? ' today' : ''}${key === selected ? ' selected' : ''}${inMonth ? '' : ' out'}`}
                onClick={() => { setSelected(key); if (gran === 'month' && !inMonth) { const [y, m] = key.slice(0, 7).split('-').map(Number); setCursor({ y, m: m - 1 }) } }}>
                <span className="ck-agenda-daynum">{Number(key.slice(8, 10))}</span>
                <span className="ck-agenda-dots" aria-hidden>
                  {tks.slice(0, 3).map((t: TaskDueLike) => <i key={t.id} className="dot task" style={{ background: t.color || 'var(--accent)' }} />)}
                  {occs.slice(0, 3).map((o) => <i key={o.occId} className="dot event" />)}
                  {(tks.length + occs.length) > 6 && <em>+{tks.length + occs.length - 6}</em>}
                </span>
                {gran === 'week' && <span className="ck-agenda-cell-items">
                  {occs.map((o) => <span key={o.occId} className="ck-agenda-chip event">{o.allDay ? '' : new Date(o.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ' '}{o.title}{o.recurWeekly ? ' 🔁' : ''}</span>)}
                  {tks.map((t: TaskDueLike) => <span key={t.id} className="ck-agenda-chip task">Échéance : {t.title}</span>)}
                </span>}
              </button>
            )
          })}
        </div>
      )}
      <aside className="ck-agenda-day" aria-label={`Détail du ${selected}`}>
        <div className="ck-agenda-day-head">
          <h4>{new Date(selected + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h4>
          <button type="button" className="ck-agenda-btn" onClick={() => openNew(selected)}><Plus size={13} aria-hidden /> Événement</button>
        </div>
        {selOcc.length === 0 && selTasks.length === 0 && <p className="ck-agenda-empty">Rien ce jour-là.</p>}
        <ul className="ck-agenda-day-list">
          {selOcc.map((o) => (
            <li key={o.occId} className="ck-agenda-day-item">
              <span className="ck-agenda-chip event">{o.allDay ? 'Toute la journée' : new Date(o.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} — {o.title}{o.recurWeekly ? ' 🔁' : ''}</span>
              {o.note && <small>{o.note}</small>}
              <span className="ck-agenda-item-actions">
                <button type="button" className="ck-mini" onClick={() => { const base = events.find((x) => x.id === o.eventId); if (base) openEdit(base) }} aria-label={`Modifier ${o.title}`}>✎</button>
                <button type="button" className="ck-mini danger" onClick={async () => { await ctx.delEvent(o.eventId); notify('Événement supprimé') }} aria-label={`Supprimer ${o.title}`}>✕</button>
              </span>
            </li>
          ))}
          {selTasks.map((t: TaskDueLike) => (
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
            <label className="ck-agenda-allday"><input type="checkbox" checked={form.recurWeekly} onChange={(e) => setForm({ ...form, recurWeekly: e.target.checked })} /> 🔁 Répéter chaque semaine</label>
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
