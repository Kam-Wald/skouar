import { useEffect, useRef, useState } from 'react'
import type { CkCtx } from '../CockpitApp'
import {
  BREATH,
  breathPos,
  checkState,
  dayKey,
  dueChip,
  fmt,
  frogSuggestion,
  goalProgress,
  pomodoroPlan,
  resumeTimer,
  snapTimer,
  weekStartOf,
  type PomSegment,
  type TimerMode,
  type TimerSnap
} from '../logic'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { askNotifPermission, beep, notifyOS, startNoise, type NoiseKind } from '../fx'
import { loadKV, saveKV, uid, type CkSession } from '../store'

interface TimerState {
  mode: TimerMode
  running: boolean
  label: string
  remaining: number
  total: number
  endAt: number
  plan: PomSegment[]
  segIdx: number
  cycles: number
  phaseIdx: number
}

const IDLE: TimerState = { mode: 'pomodoro', running: false, label: 'Prêt', remaining: 0, total: 0, endAt: 0, plan: [], segIdx: 0, cycles: 0, phaseIdx: 0 }

const R = 52
const CIRC = 2 * Math.PI * R

const MOODS: { n: number; icon: string; label: string }[] = [
  { n: 1, icon: '😫', label: 'très fatigué' },
  { n: 2, icon: '😕', label: 'fatigué' },
  { n: 3, icon: '🙂', label: 'en forme' },
  { n: 4, icon: '😄', label: 'très en forme' }
]

const TECHNIQUES: {
  label: string
  desc: string
  icon: string
  run: (api: {
    setMode: (m: TimerMode) => void
    startPomodoro: () => void
    startCountdown: (min: number) => void
    startBreath: () => void
    setFocusMin: (n: number) => void
    setPauseMin: (n: number) => void
    setLongMin: (n: number) => void
    setCycles: (n: number) => void
  }) => void
}[] = [
  { label: 'Pomodoro 25/5', desc: '4 cycles, longue pause 15 min', icon: '🍅', run: (a) => { a.setFocusMin(25); a.setPauseMin(5); a.setLongMin(15); a.setCycles(4); a.setMode('pomodoro'); a.startPomodoro() } },
  { label: '52/17', desc: '2 cycles de focus profond', icon: '🎯', run: (a) => { a.setFocusMin(52); a.setPauseMin(17); a.setLongMin(30); a.setCycles(2); a.setMode('pomodoro'); a.startPomodoro() } },
  { label: 'Respiration 4-7-8', desc: 'Inspire 4 s, retiens 7 s, expire 8 s', icon: '🌬️', run: (a) => { a.setMode('breath'); a.startBreath() } },
  { label: 'Timebox 10 min', desc: 'Compte à rebours pour une petite tâche', icon: '⏳', run: (a) => { a.setMode('countdown'); a.startCountdown(10) } }
]

export default function TodayView({ ctx }: { ctx: CkCtx }): JSX.Element {
  const [t, setT] = useState<TimerState>(IDLE)
  const [mode, setMode] = useState<TimerMode>('pomodoro')
  const [focusMin, setFocusMin] = useState(25)
  const [pauseMin, setPauseMin] = useState(5)
  const [longMin, setLongMin] = useState(15)
  const [cycles, setCycles] = useState(4)
  const [cdMin, setCdMin] = useState(25)
  const [taskId, setTaskId] = useState('')
  const [pendingEnergy, setPendingEnergy] = useState<string | null>(null)
  const [newRoutine, setNewRoutine] = useState('')
  const [newIcon, setNewIcon] = useState('🧘')
  const [newItem, setNewItem] = useState('')
  const [newTarget, setNewTarget] = useState(0)
  const [newGoal, setNewGoal] = useState('')
  const [blanks, setBlanks] = useState(0)
  const [showShutdown, setShowShutdown] = useState(false)
  const [shChecks, setShChecks] = useState([false, false, false])
  const [shNote, setShNote] = useState('')
  const [remAt, setRemAt] = useState('')
  const [remMsg, setRemMsg] = useState('')
  const [editRoutineId, setEditRoutineId] = useState<string | null>(null)
  const [editItemId, setEditItemId] = useState<string | null>(null)
  const [editGoalId, setEditGoalId] = useState<string | null>(null)
  const [editRemId, setEditRemId] = useState<string | null>(null)
  const [resume, setResume] = useState<{ snap: TimerSnap; remaining: number; expired: boolean } | null>(null)
  const [mood, setMood] = useState<number | null>(null)
  const [noiseKind, setNoiseKind] = useState<'' | NoiseKind>('')
  const [noiseVol, setNoiseVol] = useState(0.3)
  const noiseStopRef = useRef<(() => void) | null>(null)
  const tRef = useRef(t)
  tRef.current = t
  const taskIdRef = useRef(taskId)
  taskIdRef.current = taskId
  const todayTaskRef = useRef(ctx.todayTask)
  todayTaskRef.current = ctx.todayTask
  const hydrated = useRef(false)
  const startChronoAtRef = useRef(0)
  const savingChrono = useRef(false)
  const expiredKeyRef = useRef('')
  useDismiss('ck-shutdown', showShutdown, () => setShowShutdown(false))

  useEffect(() => {
    void loadKV<TimerSnap>('ck:timer').then((s) => {
      hydrated.current = true
      if (s && s.running) {
        const r = resumeTimer(s, Date.now())
        if (r) setResume(r)
      }
    })
    void loadKV<number>(`ck:mood:${ctx.today}`).then((v) => setMood(typeof v === 'number' ? v : null))
    void loadKV<{ kind: string; vol: number }>('ck:noise').then((n) => {
      if (n && (n.kind === 'brown' || n.kind === 'pink' || n.kind === 'white')) {
        setNoiseKind(n.kind)
        setNoiseVol(typeof n.vol === 'number' ? n.vol : 0.3)
      }
    })
    const onCmd = (e: Event): void => {
      const m = (e as CustomEvent<string>).detail
      if (m === 'pomodoro') startPomodoro()
      else if (m === 'countdown') startCountdown(cdMin)
      else if (m === 'chrono') doStartChrono()
      else if (m === 'breath') startBreath()
    }
    window.addEventListener('ck:timer-cmd', onCmd)
    return () => window.removeEventListener('ck:timer-cmd', onCmd)
  }, [cdMin, focusMin, pauseMin, longMin, cycles])

  useEffect(() => {
    if (!hydrated.current) return
    const id = setTimeout(() => {
      void saveKV('ck:timer', t.running ? snapTimer({ ...t, taskId: taskIdRef.current, chronoStart: startChronoAtRef.current }, Date.now()) : null)
    }, 700)
    return () => clearTimeout(id)
  }, [t, taskId])

  const saveSession = async (kind: CkSession['kind'], label: string, plannedSec: number, actualSec: number, trackTask = kind === 'focus'): Promise<CkSession> => {
    const linked = trackTask ? taskIdRef.current || todayTaskRef.current : null
    const s: CkSession = { id: uid(), taskId: linked || null, label, kind, plannedSec, actualSec, at: Date.now(), energy: null }
    await ctx.addSess(s)
    if (s.taskId) {
      const task = ctx.tasks.find((x) => x.id === s.taskId)
      if (task) await ctx.saveTask({ ...task, actualMin: task.actualMin + Math.round(actualSec / 60) })
    }
    return s
  }

  const startSeg = (plan: PomSegment[], idx: number): void => {
    const seg = plan[idx]
    setT({ mode: 'pomodoro', running: true, label: seg.label, remaining: seg.sec, total: seg.sec, endAt: Date.now() + seg.sec * 1000, plan, segIdx: idx, cycles: 0, phaseIdx: 0 })
  }

  const expire = async (cur: TimerState): Promise<void> => {
    beep()
    if (cur.mode === 'pomodoro') {
      const seg = cur.plan[cur.segIdx]
      const s = await saveSession(seg.kind, seg.label, seg.sec, seg.sec)
      notifyOS(`${seg.label} terminé`)
      notify(`${seg.label} terminé — ${fmt(seg.sec)}`)
      if (seg.kind === 'focus') setPendingEnergy(s.id)
      if (cur.segIdx + 1 < cur.plan.length) startSeg(cur.plan, cur.segIdx + 1)
      else setT({ ...IDLE, mode: 'pomodoro', label: 'Session terminée 🎉' })
    } else if (cur.mode === 'countdown') {
      await saveSession('custom', 'Compte à rebours', cur.total, cur.total)
      notifyOS('Compte à rebours terminé')
      notify('Compte à rebours terminé')
      setT({ ...IDLE, mode: 'countdown', label: 'Terminé 🎉' })
    } else if (cur.mode === 'breath') {
      if (cur.phaseIdx + 1 < BREATH.length) {
        const ph = BREATH[cur.phaseIdx + 1]
        setT({ ...cur, phaseIdx: cur.phaseIdx + 1, label: ph.label, remaining: ph.sec, total: ph.sec, endAt: Date.now() + ph.sec * 1000 })
      } else {
        const ph = BREATH[0]
        setT({ ...cur, phaseIdx: 0, cycles: cur.cycles + 1, label: `${ph.label} (cycle ${cur.cycles + 1})`, remaining: ph.sec, total: ph.sec, endAt: Date.now() + ph.sec * 1000 })
      }
    }
  }

  useEffect(() => {
    if (!t.running) return
    const iv = setInterval(() => {
      const cur = tRef.current
      if (!cur.running) return
      const rem = cur.mode === 'chrono' ? Math.max(0, Math.round((Date.now() - startChronoAtRef.current) / 1000)) : Math.max(0, Math.round((cur.endAt - Date.now()) / 1000))
      if (rem <= 0 && cur.mode !== 'chrono') {
        const key = `${cur.mode}:${cur.endAt}:${cur.segIdx}:${cur.phaseIdx}`
        if (expiredKeyRef.current === key) return
        expiredKeyRef.current = key
        setT({ ...cur, remaining: 0 })
        void expire(cur)
      } else setT({ ...cur, remaining: rem })
    }, 250)
    return () => clearInterval(iv)
  }, [t.running])

  const startPomodoro = (): void => startSeg(pomodoroPlan(focusMin, pauseMin, longMin, cycles), 0)
  const startCountdown = (min: number): void => {
    const sec = Math.max(1, Math.round(min)) * 60
    setT({ ...IDLE, mode: 'countdown', running: true, label: 'Compte à rebours', remaining: sec, total: sec, endAt: Date.now() + sec * 1000 })
  }
  const doStartChrono = (): void => {
    startChronoAtRef.current = Date.now()
    setT({ ...IDLE, mode: 'chrono', running: true, label: 'Chrono', remaining: 0, total: 0, endAt: 0 })
  }
  const startBreath = (): void => {
    const ph = BREATH[0]
    setT({ ...IDLE, mode: 'breath', running: true, label: ph.label, remaining: ph.sec, total: ph.sec, endAt: Date.now() + ph.sec * 1000 })
  }
  const stopTimer = async (): Promise<void> => {
    const cur = tRef.current
    if (!cur.running || savingChrono.current) return
    if (cur.mode === 'chrono') {
      savingChrono.current = true
      try {
        const elapsed = Math.round((Date.now() - startChronoAtRef.current) / 1000)
        if (elapsed >= 1) await saveSession('custom', 'Chrono libre', 0, elapsed, true)
        notify(elapsed >= 1 ? 'Chrono arrêté et enregistré' : 'Chrono arrêté')
      } catch {
        notify('Impossible d’enregistrer le chrono. Réessaie.')
        return
      } finally {
        savingChrono.current = false
      }
    }
    setT({ ...IDLE, mode: cur.mode, label: 'En pause' })
  }

  const logInterrupt = async (): Promise<void> => {
    await ctx.addSess({ id: uid(), taskId: taskIdRef.current || todayTaskRef.current || null, label: 'Interruption', kind: 'interrupt', plannedSec: 0, actualSec: 0, at: Date.now(), energy: null })
    notify('Interruption notée 😵')
  }

  const pickEnergy = async (n: number): Promise<void> => {
    if (!pendingEnergy) return
    const s = ctx.sessions.find((x) => x.id === pendingEnergy)
    if (s) await ctx.putSess({ ...s, energy: n })
    setPendingEnergy(null)
    notify(`Énergie notée : ${n}/5`)
  }

  const resumeNow = (): void => {
    if (!resume) return
    const s = resume.snap
    setTaskId(s.taskId)
    if (s.mode === 'chrono') {
      startChronoAtRef.current = s.chronoStart || Date.now()
      setT({ mode: 'chrono', running: true, label: s.label, remaining: 0, total: 0, endAt: 0, plan: [], segIdx: 0, cycles: 0, phaseIdx: 0 })
    } else {
      const rem = Math.max(0, resume.remaining)
      setT({ mode: s.mode, running: true, label: s.label, remaining: rem, total: s.totalSec, endAt: Date.now() + rem * 1000, plan: s.plan, segIdx: s.segIdx, cycles: s.cycles, phaseIdx: s.phaseIdx })
    }
    setResume(null)
    notify(`Minuteur repris — ${fmt(Math.max(0, resume.remaining))} restantes ⏱`)
  }
  const abandonResume = async (): Promise<void> => {
    await saveKV('ck:timer', null)
    setResume(null)
    notify('Minuteur abandonné')
  }

  const setNoise = (kind: '' | NoiseKind, vol: number): void => {
    setNoiseKind(kind)
    setNoiseVol(vol)
    void saveKV('ck:noise', { kind, vol })
  }

  useEffect(() => {
    if (noiseStopRef.current) {
      noiseStopRef.current()
      noiseStopRef.current = null
    }
    if (t.running && noiseKind) noiseStopRef.current = startNoise(noiseKind, noiseVol)
    return () => {
      if (noiseStopRef.current) {
        noiseStopRef.current()
        noiseStopRef.current = null
      }
    }
  }, [t.running, noiseKind, noiseVol])

  const frac = t.total > 0 ? t.remaining / t.total : t.mode === 'chrono' ? 1 : 0
  const chronoElapsed = t.mode === 'chrono' && t.running ? Math.max(0, Math.round((Date.now() - startChronoAtRef.current) / 1000)) : t.remaining
  const display = t.mode === 'chrono' ? fmt(chronoElapsed) : fmt(t.remaining)

  useEffect(() => {
    document.title = t.running ? `${display} · ${t.label} — Cockpit` : 'Cockpit · Skouar'
    return () => {
      document.title = 'Cockpit · Skouar'
    }
  }, [t.running, display, t.label])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      const tag = el?.tagName ?? ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
      e.preventDefault()
      const cur = tRef.current
      if (cur.running) void stopTimer()
      else if (mode === 'pomodoro') startPomodoro()
      else if (mode === 'countdown') startCountdown(cdMin)
      else if (mode === 'chrono') doStartChrono()
      else startBreath()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mode, cdMin, focusMin, pauseMin, longMin, cycles])

  const openTasks = ctx.tasks.filter((x) => x.col === 'todo' || x.col === 'doing')
  const dueToday = openTasks.filter((x) => x.due && dueChip(x, ctx.today) !== 'future').sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))
  const todayTaskObj = ctx.tasks.find((x) => x.id === ctx.todayTask)
  const frog = frogSuggestion(ctx.tasks)
  const stateOf = (rid: string) =>
    checkState(ctx.routines.find((r) => r.id === rid) ?? { target: 0 }, ctx.checks.find((c) => c.day === ctx.today && c.routineId === rid))
  const focusRunning = t.running && t.mode === 'pomodoro' && t.plan[t.segIdx]?.kind === 'focus'
  const upcoming = ctx.reminders.filter((r) => !r.done && r.at > Date.now()).slice(0, 6)
  const todaySessions = ctx.sessions.filter((session) => dayKey(new Date(session.at)) === ctx.today)
  const todayFocusSeconds = todaySessions.reduce((total, session) => total + (session.kind === 'focus' ? session.actualSec : 0), 0)
  const todayChronoSeconds = todaySessions.reduce((total, session) => total + (session.kind === 'custom' && session.label === 'Chrono libre' ? session.actualSec : 0), 0)
  const todayInt = ctx.sessions.filter((s) => s.kind === 'interrupt' && dayKey(new Date(s.at)) === ctx.today).length
  const goalsWeek = goalProgress(ctx.goals, ctx.tasks, weekStartOf())

  const setMoodDay = (n: number | null): void => {
    setMood(n)
    void saveKV(`ck:mood:${ctx.today}`, n)
  }

  const doReset = async (): Promise<void> => {
    await ctx.resetToday()
    setMoodDay(null)
    setBlanks(2)
  }

  return (
    <div className="ck-today">
      <div className="ck-today-side ck-time-column">
      <section className="ck-card ck-timer-card">
        <div className="ck-modes" role="tablist" aria-label="Mode de minuteur">
          {([['pomodoro', '🍅 Pomodoro'], ['countdown', '⏳ Compte à rebours'], ['chrono', '▶️ Chrono'], ['breath', '🌬️ Respiration']] as [TimerMode, string][]).map(([m, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} className={`ck-chip${mode === m ? ' active' : ''}`} onClick={() => { setMode(m); if (!tRef.current.running) setT({ ...IDLE, mode: m }) }}>
              {label}
            </button>
          ))}
        </div>

        {resume && !t.running && (
          <div className="ck-resume" role="status">
            <span>
              ⏱ Minuteur en cours à la fermeture de l’appli : <strong>{fmt(resume.remaining)}</strong> restantes ({resume.snap.label})
            </span>
            <button type="button" className="ck-btn primary" onClick={resumeNow}>
              ▶ Reprendre ({fmt(Math.max(0, resume.remaining))})
            </button>
            <button type="button" className="ck-btn ghost" onClick={() => void abandonResume()}>
              Abandonner
            </button>
          </div>
        )}

        {mode === 'pomodoro' && !t.running && (
          <div className="ck-pomo-params">
            <label>
              Focus
              <input aria-label="Minutes de focus" type="number" min={1} max={180} value={focusMin} onChange={(e) => setFocusMin(Number(e.target.value))} />
              min
            </label>
            <label>
              Pause
              <input aria-label="Minutes de pause" type="number" min={1} max={60} value={pauseMin} onChange={(e) => setPauseMin(Number(e.target.value))} />
              min
            </label>
            <label>
              Longue
              <input aria-label="Minutes de longue pause" type="number" min={1} max={120} value={longMin} onChange={(e) => setLongMin(Number(e.target.value))} />
              min
            </label>
            <label>
              Cycles
              <input aria-label="Nombre de cycles" type="number" min={1} max={8} value={cycles} onChange={(e) => setCycles(Number(e.target.value))} />
            </label>
          </div>
        )}
        {mode === 'countdown' && !t.running && (
          <div className="ck-pomo-params">
            <label>
              Durée
              <input aria-label="Durée du compte à rebours en minutes" type="number" min={1} max={240} value={cdMin} onChange={(e) => setCdMin(Number(e.target.value))} />
              min
            </label>
          </div>
        )}

        {t.mode === 'breath' ? (
          <div className="ck-breath">
            <div className="ck-time">{display}</div>
            <div className="ck-breath-track">
              <div className="ck-breath-dot" style={{ left: `${breathPos(t.phaseIdx, t.remaining, t.total) * 100}%` }} />
            </div>
            <div className="ck-timer-label">{t.label}</div>
            <div className="ck-timer-sub">cycle {t.cycles + 1} · inspire → · retiens · ← expire</div>
          </div>
        ) : (
          <div className="ck-ring-wrap">
            <svg viewBox="0 0 120 120" className="ck-ring" aria-hidden>
              <circle cx="60" cy="60" r={R} className="ck-ring-bg" />
              <circle cx="60" cy="60" r={R} className={`ck-ring-fg${t.running ? ' on' : ''}`} strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - frac)} transform="rotate(-90 60 60)" />
            </svg>
            <div className="ck-ring-center">
              <div className="ck-time">{display}</div>
              <div className="ck-timer-label">{t.label}</div>
              {t.mode === 'pomodoro' && t.plan.length > 0 && (
                <div className="ck-timer-sub">
                  segment {t.segIdx + 1}/{t.plan.length}
                </div>
              )}
            </div>
          </div>
        )}

        {t.mode === 'pomodoro' && t.plan.length > 0 && (
          <div className="ck-pills" aria-label="Segments du plan Pomodoro">
            {t.plan.map((seg, i) => (
              <span
                key={i}
                className={`ck-pill${i < t.segIdx ? ' done' : ''}${i === t.segIdx && t.running ? ' cur' : ''}`}
                title={`${seg.label} — ${fmt(seg.sec)}`}
              >
                {seg.kind === 'focus' ? '🍅' : '☕'}
              </span>
            ))}
          </div>
        )}

        <div className="ck-timer-controls">
          {!t.running ? (
            <button
              type="button"
              className="ck-btn primary"
              aria-label="Démarrer le minuteur"
              onClick={() => {
                if (mode === 'pomodoro') startPomodoro()
                else if (mode === 'countdown') startCountdown(cdMin)
                else if (mode === 'chrono') doStartChrono()
                else startBreath()
              }}
            >
              ▶ Démarrer
            </button>
          ) : (
            <button type="button" className="ck-btn" aria-label="Arrêter le minuteur" onClick={() => void stopTimer()}>
              ⏸ Arrêter
            </button>
          )}
          {focusRunning && (
            <button type="button" className="ck-btn ghost" aria-label="Noter une interruption" title="Noter une interruption" onClick={() => void logInterrupt()}>
              😵 interruption{todayInt > 0 ? ` (${todayInt})` : ''}
            </button>
          )}
          {t.running && t.mode !== 'chrono' && (
            <button type="button" className="ck-btn ghost" aria-label="Passer au segment suivant" onClick={() => { const cur = tRef.current; setT({ ...cur, endAt: Date.now() + 1000 }) }}>
              ⏭ Passer
            </button>
          )}
          <button type="button" className="ck-btn ghost" aria-label="Réinitialiser le minuteur" onClick={() => setT({ ...IDLE, mode })}>
            ↺ Reset
          </button>
        </div>

        <label className="ck-task-pick">
          Tâche liée au minuteur
          <select aria-label="Tâche liée au minuteur" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
            <option value="">{ctx.todayTask ? '— grenouille du jour auto —' : openTasks.length ? '— aucune —' : '— crée d’abord une tâche (N) —'}</option>
            {dueToday.length > 0 && (
              <optgroup label="📅 Aujourd’hui / en retard">
                {dueToday.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Toutes les tâches ouvertes">
              {openTasks
                .filter((x) => !x.due || dueChip(x, ctx.today) === 'future')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.col === 'doing' ? '▶ ' : ''}
                    {x.title}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>

        {pendingEnergy && (
          <div className="ck-energy">
            <span>Énergie pendant ce focus ?</span>
            <div className="ck-energy-btns">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className="ck-chip" aria-label={`Énergie ${n} sur 5`} onClick={() => void pickEnergy(n)}>
                  {n}
                </button>
              ))}
              <button type="button" className="ck-chip" aria-label="Ignorer la note d’énergie" onClick={() => setPendingEnergy(null)}>
                ✕
              </button>
            </div>
          </div>
        )}

        <button type="button" className="ck-btn ghost ck-notif" onClick={() => void askNotifPermission()}>
          🔔 Activer les notifications
        </button>
        <div className="ck-noise">
          <label>
            🔊 Bruit de focus
            <select
              className="ck-input"
              aria-label="Bruit de focus"
              value={noiseKind}
              onChange={(e) => setNoise(e.target.value as '' | NoiseKind, noiseVol)}
            >
              <option value="">silencieux</option>
              <option value="brown">brun</option>
              <option value="pink">rose</option>
              <option value="white">blanc</option>
            </select>
          </label>
          <input
            aria-label="Volume du bruit"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={noiseVol}
            disabled={!noiseKind}
            onChange={(e) => setNoise(noiseKind, Number(e.target.value))}
          />
          <span className="ck-hint">{t.running && noiseKind ? 'joue pendant le minuteur' : 'silencieux par défaut'}</span>
        </div>

        <p className="ck-hint ck-kbd-hint">
          <span className="ck-kbd">Espace</span> démarrer / arrêter · <span className="ck-kbd">N</span> tâche rapide
        </p>
      </section>

      <section className="ck-card ck-time-summary" aria-label="Suivi du temps">
        <h3 className="ck-card-title">Suivi du temps aujourd’hui</h3>
        <dl>
          <div><dt>Focus</dt><dd>{fmt(todayFocusSeconds)}</dd></div>
          <div><dt>Chrono libre</dt><dd>{fmt(todayChronoSeconds)}</dd></div>
        </dl>
        {!(t.running || resume) && <button type="button" className="ck-btn" onClick={() => { setMode('chrono'); doStartChrono() }}>Démarrer un chrono libre</button>}
        {t.running && t.mode === 'chrono' && <button type="button" className="ck-btn" onClick={() => void stopTimer()}>Arrêter et enregistrer le chrono</button>}
      </section>
      </div>
      <div className="ck-today-side">
        <section className="ck-card">
          <div className="ck-card-head-row">
            <h3 className="ck-card-title">✅ Checklist du jour</h3>
            <button type="button" className="ck-mini" aria-label="Nouvelle journée" title="Nouvelle journée : décoche les routines, vide les items du jour et l’énergie, laisse 2 cases" onClick={() => void doReset()}>
              🌅 Nouvelle journée
            </button>
          </div>
          <div className="ck-check-cols">
            <div>
              <p className="ck-col-sub">Tâches du jour</p>
              <ul className="ck-checks">
                {ctx.dayItems.map((it) => (
                  <li key={it.id} className="ck-check-row">
                    {editItemId === it.id ? (
                      <input
                        className="ck-input ck-edit-inline"
                        aria-label={`Modifier l’item ${it.label}`}
                        defaultValue={it.label}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                            void ctx.editDayItem({ ...it, label: e.currentTarget.value.trim() })
                            setEditItemId(null)
                          }
                        }}
                      />
                    ) : (
                      <label>
                        <input type="checkbox" checked={it.done} onChange={(e) => void ctx.toggleDayItem(it.id, e.target.checked)} />
                        <span className={it.done ? 'ck-done' : ''}>{it.label}</span>
                      </label>
                    )}
                    {editItemId !== it.id && (
                      <>
                        <button type="button" className="ck-mini" aria-label={`Modifier l’item ${it.label}`} onClick={() => setEditItemId(it.id)}>
                          ✏️
                        </button>
                        <button type="button" className="ck-mini" aria-label={`Supprimer l’item ${it.label}`} onClick={() => void ctx.removeDayItem(it.id)}>
                          ✕
                        </button>
                      </>
                    )}
                  </li>
                ))}
                {Array.from({ length: blanks }).map((_, i) => (
                  <li key={`blank-${i}`} className="ck-check-row">
                    <label>
                      <input type="checkbox" disabled />
                      <input
                        className="ck-input ck-blank"
                        aria-label="Nouvel item du jour"
                        placeholder="…"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                            void ctx.addDayItem(e.currentTarget.value.trim())
                            setBlanks((b) => Math.max(0, b - 1))
                            e.currentTarget.value = ''
                          }
                        }}
                      />
                    </label>
                  </li>
                ))}
              </ul>
              <div className="ck-add-row">
                <input
                  className="ck-input"
                  aria-label="Nouvel item du jour"
                  placeholder="+ Item du jour…"
                  value={newItem}
                  onChange={(e) => setNewItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newItem.trim()) {
                      void ctx.addDayItem(newItem.trim())
                      setNewItem('')
                    }
                  }}
                />
                <button
                  type="button"
                  className="ck-btn"
                  aria-label="Ajouter l’item du jour"
                  onClick={() => {
                    if (newItem.trim()) {
                      void ctx.addDayItem(newItem.trim())
                      setNewItem('')
                    }
                  }}
                >
                  +
                </button>
              </div>
            </div>
            <div>
              <p className="ck-col-sub">Routines</p>
              <ul className="ck-checks">
                {ctx.routines.map((r) => {
                  const st = stateOf(r.id)
                  return (
                    <li key={r.id} className="ck-check-row">
                      {editRoutineId === r.id ? (
                        <input
                          className="ck-input ck-edit-inline"
                          aria-label={`Renommer la routine ${r.label}`}
                          defaultValue={r.label}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                              void ctx.editRoutine({ ...r, label: e.currentTarget.value.trim() })
                              setEditRoutineId(null)
                            }
                          }}
                        />
                      ) : st.mode === 'count' ? (
                        <span className="ck-count-row">
                          <span className={st.done ? 'ck-done' : ''}>
                            {r.icon} {r.label}
                          </span>
                          <span className="ck-count-ctl">
                            <button type="button" className="ck-mini" aria-label={`Diminuer ${r.label}`} onClick={() => void ctx.bumpCheck(r.id, -1)}>
                              −
                            </button>
                            <span className={`ck-count-num${st.done ? ' ok' : ''}`}>
                              {st.count}/{st.target}
                            </span>
                            <button type="button" className="ck-mini" aria-label={`Augmenter ${r.label}`} onClick={() => void ctx.bumpCheck(r.id, 1)}>
                              +
                            </button>
                          </span>
                        </span>
                      ) : (
                        <label>
                          <input type="checkbox" checked={st.done} onChange={(e) => void ctx.toggleCheck(r.id, e.target.checked)} />
                          <span className={st.done ? 'ck-done' : ''}>
                            {r.icon} {r.label}
                          </span>
                        </label>
                      )}
                      {editRoutineId !== r.id && (
                        <>
                          <button type="button" className="ck-mini" aria-label={`Modifier la routine ${r.label}`} onClick={() => setEditRoutineId(r.id)}>
                            ✏️
                          </button>
                          <button type="button" className="ck-mini" aria-label={`Supprimer la routine ${r.label}`} onClick={() => void ctx.removeRoutine(r.id)}>
                            ✕
                          </button>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
              <div className="ck-add-row">
                <input
                  className="ck-input"
                  aria-label="Nouvelle routine"
                  placeholder="Nouvelle routine…"
                  value={newRoutine}
                  onChange={(e) => setNewRoutine(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newRoutine.trim()) {
                      void ctx.addRoutine(newRoutine.trim(), newIcon, newTarget)
                      setNewRoutine('')
                      setNewTarget(0)
                    }
                  }}
                />
                <input className="ck-input ck-icon-input" aria-label="Picto de la routine" value={newIcon} maxLength={4} onChange={(e) => setNewIcon(e.target.value)} title="Picto" />
                <input className="ck-input ck-target-input" aria-label="Objectif compteur de la routine (0 = case à cocher)" type="number" min={0} max={99} value={newTarget} onChange={(e) => setNewTarget(Number(e.target.value))} title="Objectif (compteur, 0 = simple case à cocher)" />
                <button
                  type="button"
                  className="ck-btn"
                  aria-label="Ajouter la routine"
                  onClick={() => {
                    if (newRoutine.trim()) {
                      void ctx.addRoutine(newRoutine.trim(), newIcon, newTarget)
                      setNewRoutine('')
                      setNewTarget(0)
                    }
                  }}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="ck-card ck-mood">
          <h3 className="ck-card-title">⚡ Énergie du jour</h3>
          <div className="ck-mood-row" role="radiogroup" aria-label="Énergie du jour">
            {MOODS.map((m) => (
              <button
                key={m.n}
                type="button"
                role="radio"
                aria-checked={mood === m.n}
                aria-label={`Énergie du jour ${m.n} sur 4 — ${m.label}`}
                className={`ck-mood${mood === m.n ? ' active' : ''}`}
                onClick={() => setMoodDay(mood === m.n ? null : m.n)}
              >
                {m.icon}
              </button>
            ))}
          </div>
          <p className="ck-hint">{mood ? `${MOODS.find((m) => m.n === mood)?.icon} ${MOODS.find((m) => m.n === mood)?.label}` : 'Coche ton niveau (gauche = fatigué, droite = en forme).'}</p>
        </section>
        {ctx.yesterdayShutdown?.done && ctx.yesterdayShutdown.note && (
          <section className="ck-card ck-yesterday">
            <h3 className="ck-card-title">🌙 Hier soir, tu avais noté</h3>
            <p className="ck-yesterday-note">« {ctx.yesterdayShutdown.note} »</p>
          </section>
        )}
        <section className="ck-card ck-today-task">
          <h3 className="ck-card-title">🐸 Grenouille du jour</h3>
          {todayTaskObj ? (
            <>
              <div className="ck-today-task-body">
                <span className="ck-dot" style={{ background: todayTaskObj.color }} />
                <strong>{todayTaskObj.title}</strong>
                {todayTaskObj.estMin > 0 && <span className="ck-chip-mini">⏱ {todayTaskObj.estMin} min</span>}
                {todayTaskObj.actualMin > 0 && <span className="ck-chip-mini">✓ {todayTaskObj.actualMin} min</span>}
              </div>
              <div className="ck-pop-actions">
                <button
                  type="button"
                  className="ck-btn primary"
                  aria-label="Focus grenouille — lancer un Pomodoro dessus"
                  onClick={() => {
                    setTaskId(todayTaskObj.id)
                    startPomodoro()
                  }}
                >
                  🐸 Focus grenouille
                </button>
                <button type="button" className="ck-btn ghost" aria-label="Retirer la grenouille du jour" onClick={() => void ctx.setTodayTask('')}>
                  ✕ Retirer
                </button>
              </div>
            </>
          ) : (
            <>
              <select className="ck-input" aria-label="Choisir la grenouille du jour" value="" onChange={(e) => { if (e.target.value) void ctx.setTodayTask(e.target.value) }}>
                <option value="">Choisir la tâche prioritaire du jour…</option>
                {openTasks.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
              {frog && (
                <p className="ck-suggest">
                  Suggestion : <strong>{frog.title}</strong>{' '}
                  <button type="button" className="ck-mini" onClick={() => void ctx.setTodayTask(frog.id)}>
                    choisir
                  </button>
                </p>
              )}
              {!frog && <p className="ck-hint">La tâche la plus importante de ta liste sera suggérée ici.</p>}
            </>
          )}
        </section>

        {dueToday.length > 0 && (
          <section className="ck-card">
            <h3 className="ck-card-title">📅 À faire aujourd’hui ou en retard</h3>
            <ul className="ck-dues">
              {dueToday.map((x) => (
                <li key={x.id}>
                  <button type="button" className="ck-due-row" aria-label={`Lier au minuteur : ${x.title}`} onClick={() => setTaskId(x.id)} title="Lier au minuteur">
                    <span className={`ck-due-chip ${dueChip(x, ctx.today)}`}>{dueChip(x, ctx.today) === 'late' ? '⚠️ retard' : '📅 aujourd’hui'}</span>
                    <span className="ck-due-title">{x.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="ck-card">
          <h3 className="ck-card-title">🎯 Objectifs de la semaine</h3>
          <ul className="ck-goals">
            {goalsWeek.map((g) => (
              <li key={g.id} className="ck-goal-row">
                {editGoalId === g.id ? (
                  <input
                    className="ck-input ck-edit-inline"
                    aria-label={`Modifier l’objectif ${g.label}`}
                    defaultValue={g.label}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                        void ctx.editGoal({ ...(ctx.goals.find((x) => x.id === g.id) ?? { id: g.id, weekStart: weekStartOf(), label: g.label }), label: e.currentTarget.value.trim() })
                        setEditGoalId(null)
                      }
                    }}
                  />
                ) : (
                  <>
                    <span>
                      {g.label} — {g.done}/{g.total} tâche(s)
                    </span>
                    <span className="ck-goal-pct">{Math.round(g.pct * 100)} %</span>
                  </>
                )}
                {editGoalId !== g.id && (
                  <>
                    <button type="button" className="ck-mini" aria-label={`Modifier l’objectif ${g.label}`} onClick={() => setEditGoalId(g.id)}>
                      ✏️
                    </button>
                    <button type="button" className="ck-mini" aria-label={`Supprimer l’objectif ${g.label}`} onClick={() => void ctx.removeGoal(g.id)}>
                      ✕
                    </button>
                  </>
                )}
              </li>
            ))}
            {goalsWeek.length === 0 && <li className="ck-hint">Aucun objectif cette semaine.</li>}
          </ul>
          <div className="ck-add-row">
            <input
              className="ck-input"
              aria-label="Nouvel objectif de semaine"
              placeholder="Nouvel objectif de semaine…"
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newGoal.trim()) {
                  void ctx.addGoal(newGoal.trim())
                  setNewGoal('')
                }
              }}
            />
            <button
              type="button"
              className="ck-btn"
              aria-label="Ajouter l’objectif de semaine"
              onClick={() => {
                if (newGoal.trim()) {
                  void ctx.addGoal(newGoal.trim())
                  setNewGoal('')
                }
              }}
            >
              +
            </button>
          </div>
        </section>

        <section className="ck-card">
          <h3 className="ck-card-title">🔔 Rappels</h3>
          <ul className="ck-rem">
            {upcoming.map((r) => (
              <li key={r.id} className="ck-rem-row">
                {editRemId === r.id ? (
                  <span className="ck-edit-inline">
                    <input className="ck-input ck-rem-at" aria-label="Nouvelle date du rappel" type="datetime-local" defaultValue={toLocalInput(r.at)} />
                    <input className="ck-input" aria-label="Nouveau message du rappel" defaultValue={r.msg} />
                    <button
                      type="button"
                      className="ck-mini"
                      aria-label="Enregistrer le rappel modifié"
                      onClick={(e) => {
                        const row = (e.currentTarget.closest('.ck-rem-row') as HTMLElement)
                        const at = (row.querySelector('.ck-rem-at') as HTMLInputElement).value
                        const msg = (row.querySelectorAll('.ck-input')[1] as HTMLInputElement).value
                        if (at && msg.trim()) void ctx.editReminder({ ...r, at: new Date(at).getTime(), msg: msg.trim() })
                        setEditRemId(null)
                      }}
                    >
                      ✓
                    </button>
                  </span>
                ) : (
                  <>
                    <span>🕐 {new Date(r.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="ck-rem-msg">{r.msg}</span>
                    <button type="button" className="ck-mini" aria-label={`Modifier le rappel ${r.msg}`} onClick={() => setEditRemId(r.id)}>
                      ✏️
                    </button>
                    <button type="button" className="ck-mini" aria-label={`Supprimer le rappel ${r.msg}`} onClick={() => void ctx.removeReminder(r.id)}>
                      ✕
                    </button>
                  </>
                )}
              </li>
            ))}
            {upcoming.length === 0 && <li className="ck-hint">Aucun rappel à venir.</li>}
          </ul>
          <div className="ck-add-row">
            <input className="ck-input ck-rem-at" aria-label="Date et heure du rappel" type="datetime-local" value={remAt} onChange={(e) => setRemAt(e.target.value)} />
            <input className="ck-input" aria-label="Message du rappel" placeholder="Message du rappel…" value={remMsg} onChange={(e) => setRemMsg(e.target.value)} />
            <button
              type="button"
              className="ck-btn"
              aria-label="Ajouter le rappel"
              onClick={() => {
                if (remAt && remMsg.trim()) {
                  void ctx.addReminder(new Date(remAt).getTime(), remMsg.trim())
                  setRemAt('')
                  setRemMsg('')
                }
              }}
            >
              +
            </button>
          </div>
        </section>

        <section className="ck-card">
          <h3 className="ck-card-title">🧭 Techniques guidées</h3>
          <div className="ck-tech-grid">
            {TECHNIQUES.map((tc) => (
              <button key={tc.label} type="button" className="ck-tech" onClick={() => tc.run({ setMode, startPomodoro, startCountdown, startBreath, setFocusMin, setPauseMin, setLongMin, setCycles })}>
                <span className="ck-tech-icon">{tc.icon}</span>
                <span className="ck-tech-label">{tc.label}</span>
                <span className="ck-tech-desc">{tc.desc}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="ck-card">
          <h3 className="ck-card-title">🌙 Rituel de fermeture</h3>
          {ctx.shutdown?.done ? (
            <div className="ck-shutdown-done">
              <p>Fait aujourd’hui ✅</p>
              {ctx.shutdown.note && <p className="ck-shutdown-note">« {ctx.shutdown.note} »</p>}
              <button type="button" className="ck-btn ghost" onClick={() => setShowShutdown(true)}>
                Modifier
              </button>
            </div>
          ) : (
            <>
              <p className="ck-hint">Termine ta journée proprement : note la prochaine action de demain.</p>
              <button type="button" className="ck-btn primary" aria-label="Faire mon rituel de fermeture" onClick={() => setShowShutdown(true)}>
                🌙 Faire mon rituel de fermeture
              </button>
            </>
          )}
        </section>
      </div>

      {showShutdown && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop" data-pop="ck-shutdown" role="dialog" aria-label="Rituel de fermeture">
            <h3>🌙 Rituel de fermeture</h3>
            {['La prochaine action de demain est notée', 'J’ai vidé ma tête (tout est noté dans Cockpit)', 'J’ai fermé mes onglets et conversations en cours'].map((label, i) => (
              <label key={i} className="ck-check-row">
                <input type="checkbox" checked={shChecks[i]} onChange={(e) => setShChecks((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))} />
                <span>{label}</span>
              </label>
            ))}
            <textarea className="ck-input ck-note" aria-label="Prochaine action de demain" placeholder="Prochaine action de demain…" value={shNote} onChange={(e) => setShNote(e.target.value)} />
            <div className="ck-pop-actions">
              <button type="button" className="ck-btn ghost" onClick={() => setShowShutdown(false)}>
                Annuler
              </button>
              <button
                type="button"
                className="ck-btn primary"
                aria-label="Terminer ma journée"
                onClick={() => {
                  void ctx.saveShutdown(true, shNote)
                  setShowShutdown(false)
                }}
              >
                Terminer ma journée ✅
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const toLocalInput = (at: number): string => {
  const d = new Date(at)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
