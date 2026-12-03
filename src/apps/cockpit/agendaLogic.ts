// Logique pure de l'agenda Cockpit (C7) : grilles de calendrier, regroupements, rappels, .ics.

export interface AgendaEventLike {
  id: string
  title: string
  start: string // ISO
  end?: string | null // ISO
  allDay?: boolean
  note?: string
  reminderMin?: number | null
  recurWeekly?: boolean // C7 fin : répétition chaque semaine le même jour
}

/** Occurrence concrète d'un événement (simple ou récurrent). */
export interface EventOccurrence {
  occId: string // `<id>` ou `<id>#<YYYY-MM-DD>`
  eventId: string
  title: string
  start: string // ISO
  end: string | null // ISO
  allDay: boolean
  note: string
  reminderMin: number | null
  recurWeekly: boolean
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

/** Occurrences d'un jour donné (événement simple ou récurrent hebdomadaire). */
export function occurrencesOn<T extends AgendaEventLike>(events: T[], key: string): EventOccurrence[] {
  const out: EventOccurrence[] = []
  const keyDate = parseDayKey(key)
  for (const e of events) {
    const start = new Date(e.start)
    const startKey = dayKeyOf(start)
    if (!e.recurWeekly) {
      if (startKey === key || (e.end && key > startKey && key <= dayKeyOf(new Date(e.end)))) {
        out.push({ occId: e.id, eventId: e.id, title: e.title, start: e.start, end: e.end ?? null, allDay: !!e.allDay, note: e.note ?? '', reminderMin: e.reminderMin ?? null, recurWeekly: false })
      }
      continue
    }
    // récurrent hebdo : même jour de semaine, à partir du jour de départ
    if (key < startKey) continue
    if (keyDate.getDay() !== start.getDay()) continue
    const occStart = new Date(key + 'T00:00:00')
    occStart.setHours(start.getHours(), start.getMinutes(), 0, 0)
    let occEnd: Date | null = null
    if (e.end) {
      const end = new Date(e.end)
      occEnd = new Date(key + 'T00:00:00')
      occEnd.setHours(end.getHours(), end.getMinutes(), 0, 0)
    } else if (!e.allDay) {
      occEnd = new Date(occStart.getTime() + 3600_000)
    }
    out.push({ occId: `${e.id}#${key}`, eventId: e.id, title: e.title, start: occStart.toISOString(), end: occEnd ? occEnd.toISOString() : null, allDay: !!e.allDay, note: e.note ?? '', reminderMin: e.reminderMin ?? null, recurWeekly: true })
  }
  return out.sort((a, b) => a.start.localeCompare(b.start))
}

/** Rappels d'occurrences (simples ou récurrentes) : fenêtre [start - rappel, start[. */
export function occurrenceRemindersDue(events: AgendaEventLike[], remindedKeys: Set<string>, now: number): EventOccurrence[] {
  const today = dayKeyOf(new Date(now))
  const windowDays = [addDays(today, -1), today, addDays(today, 1)]
  const out: EventOccurrence[] = []
  for (const day of windowDays) {
    for (const occ of occurrencesOn(events, day)) {
      const rm = occ.reminderMin ?? 0
      if (!rm) continue
      const start = new Date(occ.start).getTime()
      if (!remindedKeys.has(`${occ.eventId}#${day}`) && !remindedKeys.has(occ.eventId) && now >= start - rm * 60_000 && now < start) {
        out.push(occ)
      }
    }
  }
  return out
}

// --- Import .ics ---

const unescapeIcs = (s: string): string => s
  .replace(/\\n/g, '\n')
  .replace(/\,/g, ',')
  .replace(/\;/g, ';')
  .replace(/\\\\/g, '\\')

const parseIcsDate = (value: string, isDate: boolean): Date | null => {
  const v = value.trim()
  if (isDate || /^\d{8}$/.test(v)) {
    const y = Number(v.slice(0, 4)); const m = Number(v.slice(4, 6)); const d = Number(v.slice(6, 8))
    return new Date(y, m - 1, d, 0, 0, 0, 0)
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/)
  if (!m) return null
  const [, y, mo, d, h, mi, se, z] = m
  if (z === 'Z') return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +se))
  return new Date(+y, +mo - 1, +d, +h, +mi, +se, 0) // flottant = heure locale
}

export interface ParsedIcsEvent {
  title: string
  start: string // ISO
  end: string | null
  allDay: boolean
  note: string
}

/** Parse minimal d'un fichier .ics (VEVENT : DTSTART/DTEND/SUMMARY/DESCRIPTION, DATE ou datetime). */
export function parseIcs(text: string): ParsedIcsEvent[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  const lines = unfolded.split(/\r?\n/)
  const events: ParsedIcsEvent[] = []
  let cur: Record<string, string> | null = null
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!line) continue
    if (line === 'BEGIN:VEVENT') { cur = {}; continue }
    if (line === 'END:VEVENT') {
      if (cur && cur.DTSTART) {
        const isDate = (cur.DTSTART_PARAM ?? '').includes('VALUE=DATE')
        const start = parseIcsDate(cur.DTSTART, isDate)
        const endRaw = cur.DTEND ? parseIcsDate(cur.DTEND, (cur.DTEND_PARAM ?? '').includes('VALUE=DATE')) : null
        if (start) {
          events.push({
            title: unescapeIcs(cur.SUMMARY ?? 'Événement'),
            start: start.toISOString(),
            end: endRaw ? endRaw.toISOString() : null,
            allDay: isDate,
            note: unescapeIcs(cur.DESCRIPTION ?? '')
          })
        }
      }
      cur = null
      continue
    }
    if (!cur) continue
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const namePart = line.slice(0, colon)
    const value = line.slice(colon + 1)
    const name = namePart.split(';')[0].toUpperCase()
    const params = namePart.slice(name.length)
    cur[name] = value
    if (params) cur[name + '_PARAM'] = params.toUpperCase()
  }
  return events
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
      `DTEND${e.allDay ? ';VALUE=DATE' : ''}:${e.allDay ? dayKeyOf(end).replaceAll('-', '') : icsDate(end)}`, `SUMMARY:${icsEscape(e.title)}`, e.note ? `DESCRIPTION:${icsEscape(e.note)}` : 'DESCRIPTION:',
      ...(e.recurWeekly ? ['RRULE:FREQ=WEEKLY'] : []), 'END:VEVENT')
  }
  for (const t of tasks) {
    if (!t.due) continue
    const day = t.due.length > 10 ? dayKeyOf(new Date(t.due)) : t.due.slice(0, 10)
    lines.push('BEGIN:VEVENT', `UID:task-${t.id}@skouar`, `DTSTART;VALUE=DATE:${day.replaceAll('-', '')}`, `SUMMARY:${icsEscape('Échéance : ' + t.title)}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
