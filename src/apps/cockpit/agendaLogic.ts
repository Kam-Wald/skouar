// Logique pure de l'agenda Cockpit (C7) : grilles de calendrier, regroupements, rappels, .ics.

export interface AgendaEventLike {
  id: string
  title: string
  start: string // ISO
  end?: string | null // ISO
  allDay?: boolean
  note?: string
  reminderMin?: number | null
}

export interface TaskDueLike {
  id: string
  title: string
  due: string | null // 'YYYY-MM-DD' ou ISO
  col: string
  color?: string
}

export const dayKeyOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const parseDayKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0)
}

export const addDays = (key: string, n: number): string => {
  const d = parseDayKey(key)
  d.setDate(d.getDate() + n)
  return dayKeyOf(d)
}

export const addMonths = (y: number, m: number, n: number): { y: number; m: number } => {
  const total = y * 12 + m + n
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 }
}

/** Grille mensuelle : 6 semaines × 7 jours, lundi en première colonne. Retourne des day keys. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1)
  const startOffset = (first.getDay() + 6) % 7 // lundi = 0
  const start = new Date(year, month, 1 - startOffset)
  const weeks: string[] = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    weeks.push(dayKeyOf(d))
  }
  return weeks
}

export const WEEK_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
export const MONTH_LABELS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** Jours de la semaine contenant `key`, lundi → dimanche. */
export function weekOf(key: string): string[] {
  const d = parseDayKey(key)
  const mondayOffset = (d.getDay() + 6) % 7
  return Array.from({ length: 7 }, (_, i) => addDays(key, i - mondayOffset))
}

/** Regroupe des éléments par day key 'YYYY-MM-DD' (extrait depuis une date ISO ou un day key). */
export function groupByDay<T>(items: T[], dateOf: (item: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const raw = dateOf(item)
    if (!raw) continue
    const key = raw.length > 10 ? dayKeyOf(new Date(raw)) : raw.slice(0, 10)
    const list = map.get(key)
    if (list) list.push(item)
    else map.set(key, [item])
  }
  return map
}

/** Tâches dues un jour donné. */
export function tasksDueOn<T extends TaskDueLike>(tasks: T[], key: string): T[] {
  return tasks.filter((t) => t.due && (t.due.length > 10 ? dayKeyOf(new Date(t.due)) : t.due.slice(0, 10)) === key && t.col !== 'done')
}

/** Événements d'un jour donné (toute la journée ou chevauchant). */
export function eventsOn<T extends AgendaEventLike>(events: T[], key: string): T[] {
  return events.filter((e) => {
    const startKey = dayKeyOf(new Date(e.start))
    if (startKey === key) return true
    if (e.end) {
      const endKey = dayKeyOf(new Date(e.end))
      return key > startKey && key <= endKey
    }
    return false
  })
}

/** Rappels d'événements à déclencher : [start - reminderMin] <= now < start, non encore notifié. */
export function eventRemindersDue(events: AgendaEventLike[], remindedIds: Set<string>, now: number): AgendaEventLike[] {
  return events.filter((e) => {
    const rm = e.reminderMin ?? 0
    if (!rm) return false
    const start = new Date(e.start).getTime()
    return !remindedIds.has(e.id) && now >= start - rm * 60_000 && now < start
  })
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** Format .ics (UTC) : AAAAMMJJTHHMMSSZ */
export function icsDate(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
}

const icsEscape = (s: string): string => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')

/** Export .ics des événements + tâches dues. */
export function toIcs(events: AgendaEventLike[], tasks: TaskDueLike[], calendarName = 'Cockpit'): string {
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${icsEscape(calendarName)}`, 'PRODID:-//Skouar//Cockpit//FR']
  for (const e of events) {
    const start = new Date(e.start)
    const end = e.end ? new Date(e.end) : new Date(start.getTime() + (e.allDay ? 24 * 3600_000 : 3600_000))
    lines.push('BEGIN:VEVENT', `UID:${e.id}@skouar`, `DTSTART${e.allDay ? ';VALUE=DATE' : ''}:${e.allDay ? dayKeyOf(start).replaceAll('-', '') : icsDate(start)}`,
      `DTEND${e.allDay ? ';VALUE=DATE' : ''}:${e.allDay ? dayKeyOf(end).replaceAll('-', '') : icsDate(end)}`, `SUMMARY:${icsEscape(e.title)}`, e.note ? `DESCRIPTION:${icsEscape(e.note)}` : 'DESCRIPTION:', 'END:VEVENT')
  }
  for (const t of tasks) {
    if (!t.due) continue
    const day = t.due.length > 10 ? dayKeyOf(new Date(t.due)) : t.due.slice(0, 10)
    lines.push('BEGIN:VEVENT', `UID:task-${t.id}@skouar`, `DTSTART;VALUE=DATE:${day.replaceAll('-', '')}`, `SUMMARY:${icsEscape('Échéance : ' + t.title)}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
