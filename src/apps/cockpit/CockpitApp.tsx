import { useCallback, useEffect, useRef, useState } from 'react'
import '../../styles/10-cockpit.css'
import { useNavigate } from 'react-router-dom'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { useDismiss } from '../../shared/useDismiss'
import { snapshotBeforeImport } from '../../shared/backup'
import type { AppCommands } from '../../shared/cmdbar'
import { dayKey, focusByDay, fuzzyRank, lastDays, moveTask as logicMoveTask, spawnRecurring, weekStartOf, WIP_LIMIT, wipExceeded } from './logic'
import { notifyOS } from './fx'
import {
  addSession,
  delDayItem,
  delDayItemsOfDay,
  delGoal,
  delReminder,
  delRoutine,
  delSession,
  delSubtask,
  delSubtasksOf,
  delTask,
  dueReminders,
  exportAll,
  getShutdown,
  importAll,
  listChecks,
  listDayItems,
  listGoals,
  listReminders,
  listEvents,
  putEvent,
  delEvent,
  remindedEventIds,
  listSessions,
  listShutdowns,
  listSubtasks,
  listTasks,
  loadKV,
  parseCkExport,
  putCheck,
  putDayItem,
  putGoal,
  putReminder,
  putRoutine,
  putSession,
  putShutdown,
  putSubtask,
  putTask,
  saveKV,
  seedRoutines,
  uid,
  type CkDayCheck,
  type CkDayItem,
  type CkGoal,
  type CkReminder,
  type CkRoutine,
  type CkSession,
  type CkShutdown,
  type CkSubtask,
  type CkTask,
  type CkEvent
} from './store'
import TodayView from './views/TodayView'
import KanbanView from './views/KanbanView'
import MatrixView from './views/MatrixView'
import ReviewView from './views/ReviewView'
import AdviceView from './views/AdviceView'
import AgendaView from './views/AgendaView'
import { occurrenceRemindersDue } from './agendaLogic'

export type ViewId = 'today' | 'kanban' | 'matrix' | 'review' | 'advice' | 'agenda'

export interface CkCtx {
  sessions: CkSession[]
  tasks: CkTask[]
  subtasks: CkSubtask[]
  routines: CkRoutine[]
  checks: CkDayCheck[]
  dayItems: CkDayItem[]
  shutdown: CkShutdown | undefined
  yesterdayShutdown: CkShutdown | undefined
  shutdownDays: string[]
  goals: CkGoal[]
  reminders: CkReminder[]
  events: CkEvent[]
  saveEvent: (e: CkEvent) => Promise<void>
  delEvent: (id: string) => Promise<void>
  todayTask: string
  today: string
  days: string[]
  reload: () => Promise<void>
  saveTask: (t: CkTask) => Promise<void>
  deleteTask: (id: string) => Promise<void>
  moveTask: (id: string, col: CkTask['col'], index: number) => Promise<void>
  addSess: (s: CkSession) => Promise<void>
  putSess: (s: CkSession) => Promise<void>
  delSess: (id: string) => Promise<void>
  toggleCheck: (routineId: string, done: boolean) => Promise<void>
  bumpCheck: (routineId: string, delta: number) => Promise<void>
  toggleDayItem: (id: string, done: boolean) => Promise<void>
  addDayItem: (label: string) => Promise<void>
  editDayItem: (it: CkDayItem) => Promise<void>
  removeDayItem: (id: string) => Promise<void>
  resetToday: () => Promise<void>
  saveShutdown: (done: boolean, note: string) => Promise<void>
  addRoutine: (label: string, icon: string, target: number) => Promise<void>
  editRoutine: (r: CkRoutine) => Promise<void>
  removeRoutine: (id: string) => Promise<void>
  addSubtask: (taskId: string, label: string) => Promise<void>
  toggleSubtask: (st: CkSubtask, done: boolean) => Promise<void>
  removeSubtask: (id: string) => Promise<void>
  addGoal: (label: string) => Promise<void>
  editGoal: (g: CkGoal) => Promise<void>
  removeGoal: (id: string) => Promise<void>
  addReminder: (at: number, msg: string) => Promise<void>
  editReminder: (r: CkReminder) => Promise<void>
  removeReminder: (id: string) => Promise<void>
  setTodayTask: (id: string) => Promise<void>
}

const VIEWS: { id: ViewId; label: string; icon: string; sub: string; emptyTitle: string; empty: string }[] = [
  {
    id: 'today',
    label: 'Aujourd’hui',
    icon: '⏱️',
    sub: 'Minuteurs, grenouille du jour 🐸 et rituels de la journée.',
    emptyTitle: '',
    empty: ''
  },
  {
    id: 'agenda',
    label: 'Agenda',
    icon: '📅',
    sub: 'Échéances des tâches et événements ponctuels, vue mois ou semaine.',
    emptyTitle: '',
    empty: ''
  },
  {
    id: 'kanban',
    label: 'Kanban',
    icon: '🗂️',
    sub: 'Trois colonnes, limite WIP 3, glisser-déposer des cartes.',
    emptyTitle: 'Aucune tâche',
    empty: 'Crée ta première tâche avec « Tâche rapide » (N) — le kanban complet (drag & drop, édition des cartes) arrive ensuite.'
  },
  {
    id: 'matrix',
    label: 'Matrice',
    icon: '🎯',
    sub: 'Urgent / important : quatre quadrants pour décider quoi faire.',
    emptyTitle: 'Matrice vide',
    empty: 'La matrice d’Eisenhower (4 quadrants, drag & drop entre eux) arrive dans une prochaine sous-partie.'
  },
  {
    id: 'review',
    label: 'Revue',
    icon: '📊',
    sub: 'Tes 7 derniers jours en chiffres : focus, énergie, tendance.',
    emptyTitle: 'Pas encore de données',
    empty: 'Lance un minuteur et reviens ici : barres de focus, énergie moyenne, Pareto et tendance de semaine.'
  },
  {
    id: 'advice',
    label: 'Conseils',
    icon: '💡',
    sub: 'Jusqu’à 5 conseils calculés sur tes propres données.',
    emptyTitle: 'Pas encore de conseil',
    empty: 'Les conseils se calculent sur tes sessions et tes tâches — utilise Cockpit un peu et reviens ici.'
  }
]

const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'N', label: 'tâche rapide' },
  { keys: 'Espace', label: 'démarrer / arrêter le minuteur' },
  { keys: 'Ctrl K', label: 'palette de commandes' },
  { keys: 'Échap', label: 'fermer les popovers' }
]

export default function CockpitApp(): JSX.Element {
  const [view, setView] = useState<ViewId>('today')
  const [loading, setLoading] = useState(true)
  const [sessions, setSessions] = useState<CkSession[]>([])
  const [tasks, setTasks] = useState<CkTask[]>([])
  const [subtasks, setSubtasks] = useState<CkSubtask[]>([])
  const [routines, setRoutines] = useState<CkRoutine[]>([])
  const [checks, setChecks] = useState<CkDayCheck[]>([])
  const [dayItems, setDayItems] = useState<CkDayItem[]>([])
  const [shutdown, setShutdown] = useState<CkShutdown | undefined>(undefined)
  const [yesterdayShutdown, setYesterdayShutdown] = useState<CkShutdown | undefined>(undefined)
  const [shutdownDays, setShutdownDays] = useState<string[]>([])
  const [goals, setGoals] = useState<CkGoal[]>([])
  const [reminders, setReminders] = useState<CkReminder[]>([])
  const [events, setEvents] = useState<CkEvent[]>([])
  const [todayTask, setTodayTaskState] = useState('')
  const [today, setToday] = useState(dayKey(new Date()))
  const [showQuick, setShowQuick] = useState(false)
  const [quickTitle, setQuickTitle] = useState('')
  const [showHelp, setShowHelp] = useState(false)
  const [palOpen, setPalOpen] = useState(false)
  const [palQ, setPalQ] = useState('')
  const [palIdx, setPalIdx] = useState(0)
  const navigate = useNavigate()
  const [toast, setToast] = useState('')
  const [undo, setUndo] = useState<{ label: string; restore: () => Promise<void> } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const tasksRef = useRef(tasks)
  tasksRef.current = tasks
  const subtasksRef = useRef(subtasks)
  subtasksRef.current = subtasks
  const sessionsRef = useRef(sessions)
  sessionsRef.current = sessions
  const todayRef = useRef(today)
  todayRef.current = today
  const todayTaskRef = useRef(todayTask)
  todayTaskRef.current = todayTask

  useDismiss('ck-quick', showQuick, () => setShowQuick(false))
  useDismiss('ck-help', showHelp, () => setShowHelp(false))
  useDismiss('ck-pal', palOpen, () => setPalOpen(false))

  const reload = useCallback(async () => {
    const t = dayKey(new Date())
    const y = new Date()
    y.setDate(y.getDate() - 1)
    const [s, ta, st, r, c, di, sh, shs, gl, rm, ev, tt, ysh] = await Promise.all([
      listSessions(),
      listTasks(),
      listSubtasks(),
      seedRoutines(),
      listChecks(t),
      listDayItems(t),
      getShutdown(t),
      listShutdowns(),
      listGoals(),
      listReminders(),
      listEvents(),
      loadKV<string>('todayTask'),
      getShutdown(dayKey(y))
    ])
    const spawned = spawnRecurring(ta, Date.now(), uid)
    for (const sp of spawned) await putTask(sp)
    const allTasks = spawned.length ? [...ta, ...spawned].sort((a, b) => a.createdAt - b.createdAt) : ta
    setSessions(s)
    setTasks(allTasks)
    setSubtasks(st)
    setRoutines(r)
    setChecks(c)
    setDayItems(di)
    setShutdown(sh)
    setYesterdayShutdown(ysh)
    setShutdownDays(shs.filter((x) => x.done).map((x) => x.day))
    setGoals(gl)
    setReminders(rm)
    setEvents(ev)
    setTodayTaskState(tt ?? '')
    setToday(t)
    setLoading(false)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent<string>).detail ?? '')
    window.addEventListener('skouar:toast', on)
    return () => window.removeEventListener('skouar:toast', on)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 6000)
    return () => clearTimeout(t)
  }, [undo])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        setPalOpen(true)
        return
      }
      const el = e.target as HTMLElement | null
      const tag = el?.tagName ?? ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
      if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setShowQuick(true)
        return
      }
      if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setView('agenda')
      }
    }
    document.addEventListener('keydown', onKey)
    const ivDay = setInterval(() => {
      if (dayKey(new Date()) !== todayRef.current) void reload()
    }, 30000)
    const ivRem = setInterval(async () => {
      const nowMs = Date.now()
      const due = await dueReminders(nowMs)
      for (const r of due) {
        notify(`🔔 ${r.msg}`)
        notifyOS(`🔔 ${r.msg}`)
        await putReminder({ ...r, done: true })
      }
      const evs = await listEvents()
      const reminded = await remindedEventIds()
      for (const occ of occurrenceRemindersDue(evs, reminded, nowMs)) {
        notify(`📅 ${occ.title}`)
        notifyOS(`📅 ${occ.title}`)
        const day = occ.start.slice(0, 10)
        await putReminder({ id: uid(), at: new Date(occ.start).getTime(), msg: `event:${occ.eventId}#${day}`, done: true })
      }
      if (due.length) void reload()
    }, 15000)
    return () => {
      document.removeEventListener('keydown', onKey)
      clearInterval(ivDay)
      clearInterval(ivRem)
    }
  }, [reload])

  const downloadBlob = (blob: Blob, filename: string): void => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      notify('Téléchargement indisponible dans cet environnement')
      return
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const exportData = useCallback(async (filename?: string): Promise<void> => {
    const data = await exportAll()
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      filename ?? `cockpit-sauvegarde-${dayKey(new Date())}.json`
    )
    if (!filename) notify('Données exportées 💾')
  }, [])

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const text =
        typeof f.text === 'function'
          ? await f.text()
          : await new Promise<string>((res, rej) => {
              const fr = new FileReader()
              fr.onload = () => res(String(fr.result))
              fr.onerror = () => rej(fr.error)
              fr.readAsText(f)
            })
      const data = parseCkExport(text)
      await snapshotBeforeImport()
      await exportData(`cockpit-sauvegarde-avant-import-${dayKey(new Date())}.json`)
      await importAll(data)
      await reload()
      notify('Données importées 📥 — un export de sécurité a été créé avant l’import')
    } catch (err) {
      notify(`Import impossible : ${(err as Error).message}`)
    }
  }

  const createQuick = useCallback(async () => {
    const title = quickTitle.trim()
    if (!title) return
    const t: CkTask = {
      id: uid(),
      title,
      col: 'todo',
      estMin: 30,
      urgent: false,
      important: false,
      color: '#64748b',
      value: 3,
      createdAt: Date.now(),
      doneAt: null,
      actualMin: 0,
      due: null,
      tags: [],
      goalId: null,
      recur: null
    }
    await putTask(t)
    setTasks((prev) => [...prev, t].sort((a, b) => a.createdAt - b.createdAt))
    setQuickTitle('')
    setShowQuick(false)
    notify('Tâche ajoutée ⚡')
  }, [quickTitle])

  const saveTask = useCallback(async (t: CkTask) => {
    await putTask(t)
    setTasks((prev) => {
      const i = prev.findIndex((x) => x.id === t.id)
      if (i < 0) return [...prev, t].sort((a, b) => a.createdAt - b.createdAt)
      return prev.map((x) => (x.id === t.id ? t : x))
    })
    if (t.col === 'done' && t.id === todayTaskRef.current) {
      await saveKV('todayTask', '')
      setTodayTaskState('')
    }
  }, [])
  const deleteTask = useCallback(async (id: string) => {
    const t = tasksRef.current.find((x) => x.id === id)
    const subs = subtasksRef.current.filter((s) => s.taskId === id)
    await delTask(id)
    await delSubtasksOf(id)
    setTasks((prev) => prev.filter((x) => x.id !== id))
    setSubtasks((prev) => prev.filter((s) => s.taskId !== id))
    if (todayTaskRef.current === id) {
      await saveKV('todayTask', '')
      setTodayTaskState('')
    }
    if (t) {
      setUndo({
        label: `Tâche « ${t.title} » supprimée`,
        restore: async () => {
          await putTask(t)
          for (const st of subs) await putSubtask(st)
          setTasks((prev) => [...prev, t].sort((a, b) => a.createdAt - b.createdAt))
          setSubtasks((prev) => [...prev, ...subs])
        }
      })
    }
  }, [])
  const moveTaskCb = useCallback(async (id: string, col: CkTask['col'], index: number) => {
    const before = tasksRef.current
    const next = logicMoveTask(before, id, col, index)
    const changed = next.filter((t) => {
      const o = before.find((x) => x.id === t.id)
      return o && (o.col !== t.col || o.order !== t.order || o.doneAt !== t.doneAt)
    })
    for (const t of changed) await putTask(t)
    setTasks(next)
    const moved = next.find((t) => t.id === id)
    if (moved) notify(col === 'done' ? 'Tâche terminée 🎉' : 'Tâche déplacée')
  }, [])
  const addSess = useCallback(async (s: CkSession) => {
    await addSession(s)
    setSessions((prev) => [...prev, s].sort((a, b) => a.at - b.at))
  }, [])
  const putSess = useCallback(async (s: CkSession) => {
    await putSession(s)
    setSessions((prev) => prev.map((x) => (x.id === s.id ? s : x)))
  }, [])
  const delSess = useCallback(async (id: string) => {
    const s = sessionsRef.current.find((x) => x.id === id)
    await delSession(id)
    setSessions((prev) => prev.filter((x) => x.id !== id))
    if (s) {
      setUndo({
        label: 'Session supprimée',
        restore: async () => {
          await addSession(s)
          setSessions((prev) => [...prev, s].sort((a, b) => a.at - b.at))
        }
      })
    }
  }, [])
  const toggleCheck = useCallback(
    async (routineId: string, done: boolean) => {
      const t = dayKey(new Date())
      const existing = checks.find((c) => c.day === t && c.routineId === routineId)
      const row: CkDayCheck = existing ? { ...existing, done } : { id: uid(), day: t, routineId, done, count: done ? 1 : 0 }
      await putCheck(row)
      setChecks((prev) => {
        const i = prev.findIndex((c) => c.id === row.id)
        if (i >= 0) return prev.map((c) => (c.id === row.id ? row : c))
        return [...prev, row]
      })
    },
    [checks]
  )
  const bumpCheck = useCallback(
    async (routineId: string, delta: number) => {
      const t = dayKey(new Date())
      const existing = checks.find((c) => c.day === t && c.routineId === routineId)
      const routine = routines.find((r) => r.id === routineId)
      const target = routine?.target ?? 0
      const prevCount = existing?.count ?? 0
      const count = Math.max(0, prevCount + delta)
      const done = target > 0 ? count >= target : count > 0
      const row: CkDayCheck = existing ? { ...existing, done, count } : { id: uid(), day: t, routineId, done, count }
      await putCheck(row)
      setChecks((prev) => {
        const i = prev.findIndex((c) => c.id === row.id)
        if (i >= 0) return prev.map((c) => (c.id === row.id ? row : c))
        return [...prev, row]
      })
    },
    [checks, routines]
  )
  const toggleDayItem = useCallback(
    async (id: string, done: boolean) => {
      const it = dayItems.find((x) => x.id === id)
      if (!it) return
      await putDayItem({ ...it, done })
      setDayItems((prev) => prev.map((x) => (x.id === id ? { ...x, done } : x)))
    },
    [dayItems]
  )
  const addDayItem = useCallback(async (label: string) => {
    const row: CkDayItem = { id: uid(), day: dayKey(new Date()), label, done: false }
    await putDayItem(row)
    setDayItems((prev) => [...prev, row])
  }, [])
  const editDayItem = useCallback(async (it: CkDayItem) => {
    await putDayItem(it)
    setDayItems((prev) => prev.map((x) => (x.id === it.id ? it : x)))
  }, [])
  const removeDayItem = useCallback(async (id: string) => {
    await delDayItem(id)
    setDayItems((prev) => prev.filter((x) => x.id !== id))
  }, [])
  const resetToday = useCallback(async () => {
    const t = dayKey(new Date())
    for (const c of checks) await putCheck({ ...c, done: false, count: 0 })
    await delDayItemsOfDay(t)
    setChecks((prev) => prev.map((c) => ({ ...c, done: false })))
    setDayItems([])
    notify('Journée remise à zéro 🧹 (2 cases laissées)')
  }, [checks])
  const saveShutdown = useCallback(async (done: boolean, note: string) => {
    const t = dayKey(new Date())
    const row: CkShutdown = { day: t, done, note, at: Date.now() }
    await putShutdown(row)
    setShutdown(row)
    setShutdownDays((prev) => (done && !prev.includes(t) ? [...prev, t] : prev.filter((d) => d !== t || done)))
    notify(done ? 'Rituel de fermeture noté 🌙' : 'Rituel annulé')
  }, [])
  const addRoutine = useCallback(async (label: string, icon: string, target: number) => {
    const r: CkRoutine = { id: uid(), label, icon, target: Math.max(0, Math.round(target)) }
    await putRoutine(r)
    setRoutines((prev) => [...prev, r])
  }, [])
  const editRoutine = useCallback(async (r: CkRoutine) => {
    await putRoutine(r)
    setRoutines((prev) => prev.map((x) => (x.id === r.id ? r : x)))
  }, [])
  const removeRoutine = useCallback(async (id: string) => {
    await delRoutine(id)
    setRoutines((prev) => prev.filter((r) => r.id !== id))
    setChecks((prev) => prev.filter((c) => c.routineId !== id))
  }, [])
  const addSubtask = useCallback(async (taskId: string, label: string) => {
    const st: CkSubtask = { id: uid(), taskId, label, done: false }
    await putSubtask(st)
    setSubtasks((prev) => [...prev, st])
  }, [])
  const toggleSubtask = useCallback(async (st: CkSubtask, done: boolean) => {
    await putSubtask({ ...st, done })
    setSubtasks((prev) => prev.map((x) => (x.id === st.id ? { ...x, done } : x)))
  }, [])
  const removeSubtask = useCallback(async (id: string) => {
    await delSubtask(id)
    setSubtasks((prev) => prev.filter((x) => x.id !== id))
  }, [])
  const addGoal = useCallback(async (label: string) => {
    const g: CkGoal = { id: uid(), weekStart: weekStartOf(), label }
    await putGoal(g)
    setGoals((prev) => [...prev, g])
    notify('Objectif ajouté 🎯')
  }, [])
  const editGoal = useCallback(async (g: CkGoal) => {
    await putGoal(g)
    setGoals((prev) => prev.map((x) => (x.id === g.id ? g : x)))
  }, [])
  const removeGoal = useCallback(async (id: string) => {
    await delGoal(id)
    setGoals((prev) => prev.filter((g) => g.id !== id))
  }, [])
  const saveEvent = useCallback(async (e: CkEvent) => {
    await putEvent(e)
    await reload()
  }, [reload])
  const delEventCb = useCallback(async (id: string) => {
    await delEvent(id)
    await reload()
  }, [reload])
  const addReminder = useCallback(async (at: number, msg: string) => {
    const r: CkReminder = { id: uid(), at, msg, done: false }
    await putReminder(r)
    setReminders((prev) => [...prev, r].sort((a, b) => a.at - b.at))
    notify('Rappel programmé 🔔')
  }, [])
  const editReminder = useCallback(async (r: CkReminder) => {
    await putReminder(r)
    setReminders((prev) => prev.map((x) => (x.id === r.id ? r : x)).sort((a, b) => a.at - b.at))
  }, [])
  const removeReminder = useCallback(async (id: string) => {
    await delReminder(id)
    setReminders((prev) => prev.filter((r) => r.id !== id))
  }, [])
  const setTodayTask = useCallback(async (id: string) => {
    await saveKV('todayTask', id)
    setTodayTaskState(id)
    notify(id ? 'Grenouille du jour choisie 🐸' : 'Grenouille retirée')
  }, [])

  const days = lastDays(7)
  const todayMin = focusByDay(sessions, [today])[0]?.min ?? 0
  const doing = tasks.filter((t) => t.col === 'doing').length
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0]

  const ctx: CkCtx = {
    sessions,
    tasks,
    subtasks,
    routines,
    checks,
    dayItems,
    shutdown,
    yesterdayShutdown,
    shutdownDays,
    goals,
    reminders,
    events,
    saveEvent,
    delEvent: delEventCb,
    todayTask,
    today,
    days,
    reload,
    saveTask,
    deleteTask,
    moveTask: moveTaskCb,
    addSess,
    putSess,
    delSess,
    toggleCheck,
    bumpCheck,
    toggleDayItem,
    addDayItem,
    editDayItem,
    removeDayItem,
    resetToday,
    saveShutdown,
    addRoutine,
    editRoutine,
    removeRoutine,
    addSubtask,
    toggleSubtask,
    removeSubtask,
    addGoal,
    editGoal,
    removeGoal,
    addReminder,
    editReminder,
    removeReminder,
    setTodayTask
  }

  const actions: { icon: string; label: string; run: () => void }[] = [
    { icon: '⚡', label: 'Créer une tâche rapide', run: () => { setPalOpen(false); setShowQuick(true) } },
    { icon: '🍅', label: 'Démarrer un Pomodoro', run: () => { setPalOpen(false); setView('today'); window.dispatchEvent(new CustomEvent('ck:timer-cmd', { detail: 'pomodoro' })) } },
    { icon: '⏳', label: 'Compte à rebours (durée du mode)', run: () => { setPalOpen(false); setView('today'); window.dispatchEvent(new CustomEvent('ck:timer-cmd', { detail: 'countdown' })) } },
    { icon: '▶️', label: 'Démarrer le chrono', run: () => { setPalOpen(false); setView('today'); window.dispatchEvent(new CustomEvent('ck:timer-cmd', { detail: 'chrono' })) } },
    { icon: '🌬️', label: 'Respiration 4-7-8', run: () => { setPalOpen(false); setView('today'); window.dispatchEvent(new CustomEvent('ck:timer-cmd', { detail: 'breath' })) } },
    ...VIEWS.map((v) => ({ icon: v.icon, label: `Aller à la vue ${v.label}`, run: () => { setPalOpen(false); setView(v.id) } })),
    { icon: '🧘', label: 'Nouvelle routine (vue Aujourd’hui)', run: () => { setPalOpen(false); setView('today') } },
    { icon: '🔔', label: 'Nouveau rappel (vue Aujourd’hui)', run: () => { setPalOpen(false); setView('today') } },
    { icon: '🐸', label: 'Choisir la grenouille du jour (vue Aujourd’hui)', run: () => { setPalOpen(false); setView('today') } },
    { icon: '💾', label: 'Exporter les données (JSON)', run: () => { setPalOpen(false); void exportData() } },
    { icon: '🏠', label: 'Retour au launcher Skouar', run: () => { setPalOpen(false); navigate('/') } }
  ]

  const sidebar = (
    <div className="ck-side">
      <nav className="ck-nav" aria-label="Vues de Cockpit">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`ck-nav-item${view === v.id ? ' active' : ''}`}
            aria-label={`Vue ${v.label}`}
            aria-current={view === v.id ? 'page' : undefined}
            onClick={() => setView(v.id)}
          >
            <span className="ck-nav-icon" aria-hidden>
              {v.icon}
            </span>
            <span>{v.label}</span>
          </button>
        ))}
      </nav>
      <div className="ck-side-stats">
        <div>
          <span className="ck-side-stat-num">{Math.round(todayMin)}</span>
          <span className="ck-side-stat-label">min de focus aujourd’hui</span>
        </div>
        <div>
          <span className={`ck-side-stat-num${wipExceeded(doing) ? ' warn' : ''}`}>
            {doing}/{WIP_LIMIT}
          </span>
          <span className="ck-side-stat-label">tâches en cours</span>
        </div>
      </div>
      <div className="ck-side-actions">
        <div className="ck-side-io">
          <button type="button" className="ck-btn" aria-label="Exporter les données (JSON)" onClick={() => void exportData()}>
            💾 Exporter
          </button>
          <button type="button" className="ck-btn" aria-label="Importer des données (JSON)" onClick={() => fileRef.current?.click()}>
            📥 Importer
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            aria-label="Fichier de sauvegarde JSON à importer"
            className="ck-file-hidden"
            onChange={(e) => void onImportFile(e)}
          />
        </div>
        <button type="button" className="ck-btn ghost" aria-label="Aide-mémoire des raccourcis" onClick={() => setShowHelp(true)}>
          ? Raccourcis
        </button>
      </div>
    </div>
  )

  // Commandes réelles de la barre commune (lot 6) : la palette sert de recherche, sauvegarde JSON
  const commands: AppCommands = {
    search: [
      {
        id: 'pal',
        label: 'Rechercher une commande ou une vue (palette)',
        placeholder: 'Commande, vue…',
        run: (q) => {
          setPalOpen(true)
          setPalQ(q)
          setPalIdx(0)
        }
      }
    ],
    backups: [
      {
        id: 'json',
        label: 'Exporter les données Cockpit (JSON restaurable)',
        hint: `cockpit-sauvegarde-*.json`,
        run: () => void exportData()
      }
    ],
    help: [{ title: 'Cockpit', items: SHORTCUTS }]
  }

  if (loading) return <AppSkeleton />

  return (
    <AppShell
      appId="cockpit"
      appName="Cockpit"
      logo={`${import.meta.env.BASE_URL}app-icons/cockpit.svg`}
      contextTitle={current.label}
      status={Math.round(todayMin) + ' min de focus aujourd’hui'}
      sidebarStart={{
        home: { onClick: () => setView('today'), current: view === 'today' },
        create: <button type="button" className="app-sidebar-link" aria-label="Tâche rapide (N)" onClick={() => setShowQuick(true)}>Nouvelle tâche</button>
      }}
      sidebar={sidebar}
      mainClass="blocs-main ck-main"
      commands={commands}
    >
      <div className="ck-view">
        <header className="ck-view-head">
          <h1 className="ck-view-title">
            <span aria-hidden>{current.icon}</span> {current.label}
          </h1>
          <p className="ck-view-sub">{current.sub}</p>
        </header>
        {view === 'today' ? (
          <TodayView ctx={ctx} />
        ) : view === 'kanban' ? (
          <KanbanView ctx={ctx} />
        ) : view === 'matrix' ? (
          <MatrixView ctx={ctx} />
        ) : view === 'review' ? (
          <ReviewView ctx={ctx} />
        ) : view === 'advice' ? (
          <AdviceView ctx={ctx} />
        ) : view === 'agenda' ? (
          <AgendaView ctx={ctx} />
        ) : (
          <section className="ck-empty" aria-label={`Vue ${current.label}`}>
            <div className="ck-empty-icon" aria-hidden>
              {current.icon}
            </div>
            <p className="ck-empty-title">{current.emptyTitle}</p>
            <p className="ck-empty-text">{current.empty}</p>
          </section>
        )}
      </div>
      {showQuick && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop" data-pop="ck-quick" role="dialog" aria-label="Tâche rapide">
            <h3>
              ⚡ Tâche rapide <span className="ck-kbd">N</span>
            </h3>
            <input
              className="ck-input"
              aria-label="Titre de la tâche"
              autoFocus
              placeholder="Titre de la tâche…"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createQuick()
              }}
            />
            <div className="ck-pop-actions">
              <button type="button" className="ck-btn ghost" onClick={() => setShowQuick(false)}>
                Annuler
              </button>
              <button type="button" className="ck-btn primary" aria-label="Créer la tâche" disabled={!quickTitle.trim()} onClick={() => void createQuick()}>
                Créer
              </button>
            </div>
          </div>
        </div>
      )}
      {palOpen && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop ck-pal" data-pop="ck-pal" role="dialog" aria-label="Palette de commandes">
            <input
              className="ck-input"
              aria-label="Palette de commandes"
              autoFocus
              placeholder="Une commande… (Ctrl+K)"
              value={palQ}
              onChange={(e) => {
                setPalQ(e.target.value)
                setPalIdx(0)
              }}
              onKeyDown={(e) => {
                const list = fuzzyRank(palQ, actions, (a) => a.label).slice(0, 10)
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setPalIdx((i) => Math.min(i + 1, Math.max(0, list.length - 1)))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setPalIdx((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter') {
                  const a = list[palIdx] ?? list[0]
                  if (a) a.run()
                }
              }}
            />
            <ul className="ck-pal-list" role="listbox" aria-label="Commandes">
              {fuzzyRank(palQ, actions, (a) => a.label)
                .slice(0, 10)
                .map((a, i) => (
                  <li key={a.label}>
                    <button
                      type="button"
                      className={`ck-pal-item${i === palIdx ? ' active' : ''}`}
                      role="option"
                      aria-selected={i === palIdx}
                      onClick={() => a.run()}
                      onMouseEnter={() => setPalIdx(i)}
                    >
                      <span aria-hidden>{a.icon}</span>
                      <span>{a.label}</span>
                      {i === palIdx && <span className="ck-kbd">Entrée</span>}
                    </button>
                  </li>
                ))}
              {fuzzyRank(palQ, actions, (a) => a.label).length === 0 && <li className="ck-pal-empty">Aucune commande trouvée.</li>}
            </ul>
          </div>
        </div>
      )}
      {showHelp && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop" data-pop="ck-help" role="dialog" aria-label="Aide-mémoire des raccourcis">
            <h3>? Raccourcis</h3>
            <ul className="ck-shortcuts">
              {SHORTCUTS.map((s) => (
                <li key={s.keys}>
                  <span className="ck-kbd">{s.keys}</span>
                  <span>
                    {s.label}
                  </span>
                </li>
              ))}
            </ul>
            <div className="ck-pop-actions">
              <button type="button" className="ck-btn ghost" onClick={() => setShowHelp(false)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {undo && (
        <div className="toast" role="status">
          <span>{undo.label}</span>
          <button
            type="button"
            onClick={() => {
              void undo.restore()
              setUndo(null)
            }}
          >
            Annuler
          </button>
        </div>
      )}
    </AppShell>
  )
}
