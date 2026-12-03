import { createAppDb, kvOf, uid } from '../../shared/db'

export { uid }

export interface CkSession {
  id: string
  taskId: string | null
  label: string
  kind: 'focus' | 'pause' | 'custom' | 'interrupt'
  plannedSec: number
  actualSec: number
  at: number
  energy: number | null
}

export interface CkTask {
  id: string
  title: string
  col: 'todo' | 'doing' | 'done'
  estMin: number
  urgent: boolean
  important: boolean
  color: string
  value: number
  createdAt: number
  doneAt: number | null
  actualMin: number
  due: string | null
  tags: string[]
  goalId: string | null
  recur: string | null
  order?: number
}

export interface CkSubtask {
  id: string
  taskId: string
  label: string
  done: boolean
}

export interface CkRoutine {
  id: string
  label: string
  icon: string
  target: number
}

export interface CkDayCheck {
  id: string
  day: string
  routineId: string
  done: boolean
  count: number
}

export interface CkDayItem {
  id: string
  day: string
  label: string
  done: boolean
}

export interface CkShutdown {
  day: string
  done: boolean
  note: string
  at: number
}

export interface CkGoal {
  id: string
  weekStart: string
  label: string
}

export interface CkReminder {
  id: string
  at: number
  msg: string
  done: boolean
}

export interface CkEvent {
  id: string
  title: string
  start: string // ISO
  end: string | null // ISO
  allDay: boolean
  note: string
  reminderMin: number | null
  recurWeekly?: boolean
  createdAt: number
}

export const db = createAppDb('skouar-cockpit', [
  {
    version: 1,
    stores: {
      sessions: 'id, at, taskId',
      tasks: 'id, col, createdAt, doneAt',
      routines: 'id',
      dayChecks: 'id, day, routineId',
      shutdowns: 'day',
      kv: 'id'
    }
  },
  {
    version: 2,
    stores: {
      subtasks: 'id, taskId',
      dayItems: 'id, day',
      goals: 'id, weekStart',
      reminders: 'id, at, done'
    }
  },
  {
    version: 3,
    stores: {
      events: 'id, start, allDay'
    }
  }
])

export const sessionsT = db.table<CkSession, string>('sessions')
export const tasksT = db.table<CkTask, string>('tasks')
export const subtasksT = db.table<CkSubtask, string>('subtasks')
export const routinesT = db.table<CkRoutine, string>('routines')
export const dayChecksT = db.table<CkDayCheck, string>('dayChecks')
export const dayItemsT = db.table<CkDayItem, string>('dayItems')
export const shutdownsT = db.table<CkShutdown, string>('shutdowns')
export const goalsT = db.table<CkGoal, string>('goals')
export const remindersT = db.table<CkReminder, string>('reminders')
export const eventsT = db.table<CkEvent, string>('events')

const kv = kvOf(db)
export const loadKV = kv.loadKV
export const saveKV = kv.saveKV

export async function seedRoutines(): Promise<CkRoutine[]> {
  const existing = await routinesT.toArray()
  if (existing.length) return existing.map((r) => ({ ...r, target: r.target ?? 0 }))
  const defs: CkRoutine[] = [
    { id: uid(), label: 'Verres d’eau', icon: '💧', target: 8 },
    { id: uid(), label: 'Pause yeux 20-20-20 (5 min)', icon: '👀', target: 0 },
    { id: uid(), label: 'Étirements 2 min', icon: '🧘', target: 0 },
    { id: uid(), label: 'Air frais 2 min', icon: '🌬️', target: 0 }
  ]
  await routinesT.bulkPut(defs)
  return defs
}

const normTask = (t: CkTask): CkTask => ({
  ...t,
  due: t.due ?? null,
  tags: t.tags ?? [],
  goalId: t.goalId ?? null,
  recur: t.recur ?? null
})

export const listSessions = (): Promise<CkSession[]> => sessionsT.orderBy('at').toArray()
export const addSession = (s: CkSession): Promise<string> => sessionsT.put(s).then(() => s.id)
export const putSession = (s: CkSession): Promise<string> => sessionsT.put(s).then(() => s.id)
export const delSession = (id: string): Promise<void> => sessionsT.delete(id)
export const listTasks = (): Promise<CkTask[]> => tasksT.orderBy('createdAt').toArray().then((ts) => ts.map(normTask))
export const putTask = (t: CkTask): Promise<string> => tasksT.put(t).then(() => t.id)
export const delTask = (id: string): Promise<void> => tasksT.delete(id)
export const listSubtasks = (): Promise<CkSubtask[]> => subtasksT.toArray()
export const putSubtask = (s: CkSubtask): Promise<string> => subtasksT.put(s).then(() => s.id)
export const delSubtask = (id: string): Promise<void> => subtasksT.delete(id)
export const delSubtasksOf = async (taskId: string): Promise<void> => { await subtasksT.where('taskId').equals(taskId).delete() }
export const listChecks = (day: string): Promise<CkDayCheck[]> => dayChecksT.where('day').equals(day).toArray().then((cs) => cs.map((c) => ({ ...c, count: c.count ?? (c.done ? 1 : 0) })))
export const putCheck = (c: CkDayCheck): Promise<string> => dayChecksT.put(c).then(() => c.id)
export const delCheck = (id: string): Promise<void> => dayChecksT.delete(id)
export const listDayItems = (day: string): Promise<CkDayItem[]> => dayItemsT.where('day').equals(day).toArray()
export const putDayItem = (i: CkDayItem): Promise<string> => dayItemsT.put(i).then(() => i.id)
export const delDayItem = (id: string): Promise<void> => dayItemsT.delete(id)
export const delDayItemsOfDay = async (day: string): Promise<void> => { await dayItemsT.where('day').equals(day).delete() }
export const getShutdown = (day: string): Promise<CkShutdown | undefined> => shutdownsT.get(day)
export const putShutdown = (s: CkShutdown): Promise<string> => shutdownsT.put(s).then(() => s.day)
export const listShutdowns = (): Promise<CkShutdown[]> => shutdownsT.toArray()
export const listRoutines = (): Promise<CkRoutine[]> => routinesT.toArray()
export const putRoutine = (r: CkRoutine): Promise<string> => routinesT.put(r).then(() => r.id)
export const delRoutine = (id: string): Promise<void> => routinesT.delete(id)
export const listGoals = (): Promise<CkGoal[]> => goalsT.toArray()
export const putGoal = (g: CkGoal): Promise<string> => goalsT.put(g).then(() => g.id)
export const delGoal = (id: string): Promise<void> => goalsT.delete(id)
export const listReminders = (): Promise<CkReminder[]> => remindersT.orderBy('at').toArray()
export const putReminder = (r: CkReminder): Promise<string> => remindersT.put(r).then(() => r.id)
export const delReminder = (id: string): Promise<void> => remindersT.delete(id)
export const dueReminders = (now: number): Promise<CkReminder[]> =>
  remindersT.orderBy('at').toArray().then((rs) => rs.filter((r) => !r.done && r.at <= now))
export const listEvents = (): Promise<CkEvent[]> => eventsT.orderBy('start').toArray()
export const putEvent = (e: CkEvent): Promise<string> => eventsT.put(e).then(() => e.id)
export const delEvent = (id: string): Promise<void> => eventsT.delete(id)
/** ids d'événements déjà notifiés (msg 'event:<id>') */
export const remindedEventIds = (): Promise<Set<string>> =>
  remindersT.toArray().then((rs) => new Set(rs.filter((r) => r.msg.startsWith('event:')).map((r) => r.msg.slice(6))))

export interface CkExport {
  app: string
  at: number
  sessions: CkSession[]
  tasks: CkTask[]
  subtasks: CkSubtask[]
  routines: CkRoutine[]
  dayChecks: CkDayCheck[]
  dayItems: CkDayItem[]
  shutdowns: CkShutdown[]
  goals: CkGoal[]
  reminders: CkReminder[]
  events: CkEvent[]
}

export async function exportAll(): Promise<CkExport> {
  const [sessions, tasks, subtasks, routines, dayChecks, dayItems, shutdowns, goals, reminders, events] = await Promise.all([
    sessionsT.toArray(),
    tasksT.toArray(),
    subtasksT.toArray(),
    routinesT.toArray(),
    dayChecksT.toArray(),
    dayItemsT.toArray(),
    shutdownsT.toArray(),
    goalsT.toArray(),
    remindersT.toArray(),
    eventsT.toArray()
  ])
  return { app: 'skouar-cockpit', at: Date.now(), sessions, tasks, subtasks, routines, dayChecks, dayItems, shutdowns, goals, reminders, events }
}

export async function importAll(data: CkExport): Promise<void> {
  await Promise.all([
    sessionsT.clear(), tasksT.clear(), subtasksT.clear(), routinesT.clear(),
    dayChecksT.clear(), dayItemsT.clear(), shutdownsT.clear(), goalsT.clear(), remindersT.clear(), eventsT.clear()
  ])
  await Promise.all([
    sessionsT.bulkPut(data.sessions ?? []),
    tasksT.bulkPut(data.tasks ?? []),
    subtasksT.bulkPut(data.subtasks ?? []),
    routinesT.bulkPut(data.routines ?? []),
    dayChecksT.bulkPut(data.dayChecks ?? []),
    dayItemsT.bulkPut(data.dayItems ?? []),
    shutdownsT.bulkPut(data.shutdowns ?? []),
    goalsT.bulkPut(data.goals ?? []),
    remindersT.bulkPut(data.reminders ?? []),
    eventsT.bulkPut(data.events ?? [])
  ])
}


const CK_TABLES = ['sessions', 'tasks', 'subtasks', 'routines', 'dayChecks', 'dayItems', 'shutdowns', 'goals', 'reminders', 'events'] as const

export function parseCkExport(text: string): CkExport {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('JSON invalide')
  }
  const rec = data as Partial<CkExport> | null
  if (!rec || typeof rec !== 'object' || rec.app !== 'skouar-cockpit') {
    throw new Error('format non reconnu (attendu : sauvegarde Skouar Cockpit)')
  }
  const arr = (v: unknown, label: string): Record<string, unknown>[] => {
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) throw new Error(`${label} invalide (tableau attendu)`)
    for (const item of v) {
      if (!item || typeof item !== 'object' || typeof (item as { id?: unknown }).id !== 'string') {
        throw new Error(`${label} invalide (id manquant)`)
      }
    }
    return v as Record<string, unknown>[]
  }
  return {
    app: 'skouar-cockpit',
    at: typeof rec.at === 'number' ? rec.at : Date.now(),
    sessions: arr(rec.sessions, 'sessions') as unknown as CkSession[],
    tasks: arr(rec.tasks, 'tasks') as unknown as CkTask[],
    subtasks: arr(rec.subtasks, 'sous-tâches') as unknown as CkSubtask[],
    routines: arr(rec.routines, 'routines') as unknown as CkRoutine[],
    dayChecks: arr(rec.dayChecks, 'checks') as unknown as CkDayCheck[],
    dayItems: arr(rec.dayItems, 'items du jour') as unknown as CkDayItem[],
    shutdowns: (() => {
      const v = rec.shutdowns
      if (v === undefined || v === null) return [] as CkShutdown[]
      if (!Array.isArray(v)) throw new Error('fermetures invalide (tableau attendu)')
      for (const item of v) {
        if (!item || typeof item !== 'object' || typeof (item as { day?: unknown }).day !== 'string') {
          throw new Error('fermetures invalide (day manquant)')
        }
      }
      return v as CkShutdown[]
    })(),
    goals: arr(rec.goals, 'objectifs') as unknown as CkGoal[],
    reminders: arr(rec.reminders, 'rappels') as unknown as CkReminder[],
    events: arr(rec.events, 'événements') as unknown as CkEvent[]
  }
}

export const clearAllTables = (): Promise<void[]> => Promise.all(CK_TABLES.map((t) => db.table(t).clear()))
