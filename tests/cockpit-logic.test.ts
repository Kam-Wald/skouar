import { describe, it, expect } from 'vitest'
import {
  fmt,
  dayKey,
  lastDays,
  pomodoroPlan,
  focusByDay,
  estVsActual,
  pareto,
  quadOf,
  QUADS,
  WIP_LIMIT,
  wipExceeded,
  energyByDay,
  bestEnergyHour,
  adviceFor,
  reviewSummary,
  BREATH,
  weekStartOf,
  nextRecurAt,
  spawnRecurring,
  dueChip,
  interruptionsByDay,
  goalProgress,
  breathPos,
  parseTaskLines,
  allTags,
  checkState,
  weekTrend,
  sortTasks,
  filterTasks,
  reviewMarkdown,
  snapTimer,
  resumeTimer,
  frogSuggestion,
  parseDueInput,
  moveTask,
  addDaysKey,
  weekDaysOf,
  weekTrendOf,
  heatmapDays,
  heatLevel,
  fuzzyScore,
  fuzzyRank
} from '../src/apps/cockpit/logic'

const at = (y: number, m: number, d: number, h = 10): number => new Date(y, m - 1, d, h, 0, 0).getTime()

describe('fmt', () => {
  it('formate mm:ss et h:mm:ss', () => {
    expect(fmt(0)).toBe('00:00')
    expect(fmt(65)).toBe('01:05')
    expect(fmt(599)).toBe('09:59')
    expect(fmt(3661)).toBe('1:01:01')
    expect(fmt(-5)).toBe('00:00')
  })
})

describe('dayKey / lastDays', () => {
  it('dayKey padde', () => {
    expect(dayKey(new Date(2025, 0, 5))).toBe('2025-01-05')
    expect(dayKey(new Date(2025, 11, 31))).toBe('2025-12-31')
  })
  it('lastDays renvoie n jours ordonnés finissant aujourd’hui', () => {
    const now = new Date(2025, 5, 10, 15, 30)
    const days = lastDays(7, now)
    expect(days.length).toBe(7)
    expect(days[6]).toBe('2025-06-10')
    expect(days[0]).toBe('2025-06-04')
  })
})

describe('pomodoroPlan', () => {
  it('alterne focus/pause, longue pause en dernier', () => {
    const plan = pomodoroPlan(25, 5, 15, 2)
    expect(plan.map((p) => p.kind)).toEqual(['focus', 'pause', 'focus', 'pause'])
    expect(plan[0].sec).toBe(1500)
    expect(plan[1].sec).toBe(300)
    expect(plan[3].sec).toBe(900)
    expect(plan[3].label).toBe('Longue pause')
  })
  it('clamp cycles 1..8 et min 1 min', () => {
    expect(pomodoroPlan(25, 5, 15, 99).length).toBe(16)
    expect(pomodoroPlan(0, 0, 0, 0)[0].sec).toBe(60)
  })
})

describe('focusByDay', () => {
  it('somme les sessions focus par jour, ignore les autres kinds', () => {
    const days = [dayKey(new Date(2025, 5, 10)), dayKey(new Date(2025, 5, 11))]
    const sessions = [
      { kind: 'focus', actualSec: 1500, at: at(2025, 6, 10, 9) },
      { kind: 'focus', actualSec: 600, at: at(2025, 6, 10, 15) },
      { kind: 'pause', actualSec: 300, at: at(2025, 6, 10, 11) },
      { kind: 'focus', actualSec: 1800, at: at(2025, 6, 11, 9) },
      { kind: 'focus', actualSec: 9999, at: at(2024, 1, 1, 9) }
    ]
    expect(focusByDay(sessions, days)).toEqual([
      { day: days[0], min: 35 },
      { day: days[1], min: 30 }
    ])
  })
})

describe('estVsActual', () => {
  it('compare estimations et sessions focus', () => {
    const r = estVsActual([{ estMin: 30 }, { estMin: 60 }], [
      { kind: 'focus', actualSec: 2700, at: at(2025, 6, 10) },
      { kind: 'custom', actualSec: 600, at: at(2025, 6, 10) }
    ])
    expect(r).toEqual({ est: 90, act: 45 })
  })
})

describe('pareto', () => {
  it('trie par valeur décroissante, coupe à 80 %', () => {
    const tasks = [
      { id: 'a', title: 'A', col: 'done', estMin: 10, value: 50, doneAt: at(2025, 6, 1) },
      { id: 'b', title: 'B', col: 'done', estMin: 10, value: 30, doneAt: at(2025, 6, 2) },
      { id: 'c', title: 'C', col: 'done', estMin: 10, value: 20, doneAt: at(2025, 6, 3) },
      { id: 'd', title: 'D', col: 'done', estMin: 10, value: 0, doneAt: at(2025, 6, 4) },
      { id: 'e', title: 'E', col: 'todo', estMin: 10, value: 100, doneAt: null }
    ]
    const rows = pareto(tasks)
    expect(rows.map((r) => r.id)).toEqual(['a', 'b'])
    expect(rows[0].cum).toBeCloseTo(0.5)
    expect(rows[1].cum).toBeCloseTo(0.8)
  })
  it('vide si aucune tâche terminée avec valeur', () => {
    expect(pareto([{ id: 'x', title: 'X', col: 'done', estMin: 5, value: 0, doneAt: 1 }])).toEqual([])
  })
})

describe('matrice Eisenhower', () => {
  it('quadOf couvre les 4 quadrants', () => {
    expect(quadOf({ urgent: true, important: true })).toBe('do-now')
    expect(quadOf({ urgent: false, important: true })).toBe('plan')
    expect(quadOf({ urgent: true, important: false })).toBe('delegate')
    expect(quadOf({ urgent: false, important: false })).toBe('drop')
    expect(Object.keys(QUADS).length).toBe(4)
    for (const q of Object.values(QUADS)) {
      expect(q.label && q.hint && q.advice).toBeTruthy()
    }
  })
  it('wipExceeded respecte la limite', () => {
    expect(wipExceeded(WIP_LIMIT)).toBe(false)
    expect(wipExceeded(WIP_LIMIT + 1)).toBe(true)
  })
})

describe('énergie', () => {
  it('energyByDay moyenne ou null', () => {
    const days = [dayKey(new Date(2025, 5, 10)), dayKey(new Date(2025, 5, 11))]
    const sessions = [
      { kind: 'focus', actualSec: 100, at: at(2025, 6, 10, 9), energy: 4 },
      { kind: 'focus', actualSec: 100, at: at(2025, 6, 10, 11), energy: 2 },
      { kind: 'focus', actualSec: 100, at: at(2025, 6, 11, 9), energy: 5 }
    ]
    const r = energyByDay(sessions, days)
    expect(r[0]).toEqual({ day: days[0], avg: 3 })
    expect(r[1]).toEqual({ day: days[1], avg: 5 })
    expect(energyByDay([], days)[0].avg).toBeNull()
  })
  it('bestEnergyHour exige au moins 2 sessions par heure', () => {
    const sessions = [
      { kind: 'focus', actualSec: 10, at: at(2025, 6, 10, 9), energy: 5 },
      { kind: 'focus', actualSec: 10, at: at(2025, 6, 11, 9), energy: 3 },
      { kind: 'focus', actualSec: 10, at: at(2025, 6, 12, 14), energy: 5 }
    ]
    expect(bestEnergyHour(sessions)).toBe(9)
    expect(bestEnergyHour([])).toBeNull()
  })
})

describe('adviceFor', () => {
  it('déclenche les conseils pertinents, max 5', () => {
    const today = dayKey(new Date(2025, 5, 10))
    const days = lastDays(7, new Date(2025, 5, 10, 12))
    const tasks = [
      { id: 't1', title: 'Grosse tâche', col: 'todo', estMin: 300, urgent: false, important: true, value: 5, doneAt: null },
      { id: 't2', title: 'Mail rapide', col: 'todo', estMin: 2, urgent: false, important: false, value: 1, doneAt: null },
      { id: 'd1', title: 'En cours 1', col: 'doing', estMin: 30, doneAt: null },
      { id: 'd2', title: 'En cours 2', col: 'doing', estMin: 30, doneAt: null },
      { id: 'd3', title: 'En cours 3', col: 'doing', estMin: 30, doneAt: null },
      { id: 'd4', title: 'En cours 4', col: 'doing', estMin: 30, doneAt: null }
    ]
    const advices = adviceFor({ tasks, sessions: [], days, today, shutdownDays: [] })
    const icons = advices.map((a) => a.icon)
    expect(icons).toContain('✂️')
    expect(icons).toContain('🚧')
    expect(icons).toContain('⚡')
    expect(icons).toContain('🌙')
    expect(icons).toContain('🎯')
    expect(advices.length).toBeLessThanOrEqual(5)
  })
  it('conseil énergie quand bestEnergyHour existe', () => {
    const today = dayKey(new Date(2025, 5, 10))
    const days = lastDays(7, new Date(2025, 5, 10, 20))
    const sessions = [
      { kind: 'focus', actualSec: 1500, at: at(2025, 6, 9, 8), energy: 5 },
      { kind: 'focus', actualSec: 1500, at: at(2025, 6, 10, 8), energy: 4 }
    ]
    const advices = adviceFor({ tasks: [], sessions, days, today, shutdownDays: [days[6]] })
    expect(advices.some((a) => a.icon === '🔋' && a.text.includes('8 h'))).toBe(true)
  })
})

describe('reviewSummary', () => {
  it('résume la semaine honnêtement', () => {
    const lines = reviewSummary({ weekMin: 700, est: 600, act: 900, paretoRows: 3, totalDone: 10 })
    expect(lines[0]).toContain('700 min')
    expect(lines[1]).toContain('150 %')
    expect(lines[2]).toContain('Pareto')
  })
  it('estimations justes', () => {
    const lines = reviewSummary({ weekMin: 100, est: 500, act: 500, paretoRows: 0, totalDone: 0 })
    expect(lines[1]).toContain('justes')
    expect(lines.length).toBe(2)
  })
})

describe('BREATH', () => {
  it('4-7-8', () => {
    expect(BREATH.map((b) => b.sec)).toEqual([4, 7, 8])
  })
})

describe('v2 : semaine, récurrences, échéances', () => {
  it('weekStartOf renvoie le lundi', () => {
    expect(weekStartOf(new Date(2025, 5, 11))).toBe('2025-06-09')
    expect(weekStartOf(new Date(2025, 5, 15))).toBe('2025-06-09')
    expect(weekStartOf(new Date(2025, 5, 9))).toBe('2025-06-09')
  })
  it('nextRecurAt daily et hebdo', () => {
    const tue = at(2025, 6, 10, 15)
    expect(dayKey(new Date(nextRecurAt('daily', tue)!))).toBe('2025-06-11')
    expect(dayKey(new Date(nextRecurAt('3', tue)!))).toBe('2025-06-11')
    const wed = at(2025, 6, 11, 10)
    expect(dayKey(new Date(nextRecurAt('3', wed)!))).toBe('2025-06-18')
    expect(nextRecurAt('bidon', tue)).toBeNull()
  })
  it('spawnRecurring ne duplique que quand dû et sans clone ouvert', () => {
    const now = at(2025, 6, 12, 9)
    const base = { id: 'a', title: 'Sport', col: 'done', estMin: 30, recur: 'daily', doneAt: at(2025, 6, 10, 18), createdAt: 1 }
    const spawned = spawnRecurring([base as never], now, () => 'new1')
    expect(spawned.length).toBe(1)
    expect((spawned[0] as { col: string }).col).toBe('todo')
    expect((spawned[0] as { doneAt: null }).doneAt).toBeNull()
    expect(spawnRecurring([base as never], at(2025, 6, 10, 20), () => 'x').length).toBe(0)
    const withClone = [base, { id: 'b', title: 'Sport', col: 'todo', estMin: 30, recur: 'daily', doneAt: null, createdAt: 2 }]
    expect(spawnRecurring(withClone as never, now, () => 'x').length).toBe(0)
  })
  it('dueChip', () => {
    expect(dueChip({ due: '2025-06-10' }, '2025-06-10')).toBe('today')
    expect(dueChip({ due: '2025-06-09' }, '2025-06-10')).toBe('late')
    expect(dueChip({ due: '2025-06-11' }, '2025-06-10')).toBe('future')
    expect(dueChip({ due: null }, '2025-06-10')).toBeNull()
    expect(dueChip({}, '2025-06-10')).toBeNull()
  })
  it('interruptionsByDay', () => {
    const days = [dayKey(new Date(2025, 5, 10)), dayKey(new Date(2025, 5, 11))]
    const r = interruptionsByDay(
      [
        { kind: 'interrupt', actualSec: 0, at: at(2025, 6, 10, 9) },
        { kind: 'interrupt', actualSec: 0, at: at(2025, 6, 10, 11) },
        { kind: 'focus', actualSec: 100, at: at(2025, 6, 10, 10) }
      ],
      days
    )
    expect(r[0].n).toBe(2)
    expect(r[1].n).toBe(0)
  })
  it('goalProgress', () => {
    const goals = [{ id: 'g1', weekStart: '2025-06-09', label: 'Finir le rapport' }]
    const tasks = [
      { goalId: 'g1', col: 'done' },
      { goalId: 'g1', col: 'todo' },
      { goalId: 'g1', col: 'done' },
      { goalId: 'other', col: 'done' }
    ]
    const gp = goalProgress(goals, tasks, '2025-06-09')
    expect(gp).toEqual([{ id: 'g1', label: 'Finir le rapport', done: 2, total: 3, pct: 2 / 3 }])
  })
  it('breathPos : inspire →, retiens fixe, ← expire', () => {
    expect(breathPos(0, 4, 4)).toBe(0)
    expect(breathPos(0, 0, 4)).toBe(1)
    expect(breathPos(1, 7, 7)).toBe(1)
    expect(breathPos(2, 8, 8)).toBe(1)
    expect(breathPos(2, 0, 8)).toBe(0)
    expect(breathPos(0, 0, 0)).toBe(0)
  })
  it('parseTaskLines nettoie les puces', () => {
    expect(parseTaskLines('- a\nb\n• c\n\n  - d  \n')).toEqual(['a', 'b', 'c', 'd'])
  })
  it('allTags unique et trié', () => {
    expect(allTags([{ tags: ['pro', 'urgent'] }, { tags: ['pro'] }, {}])).toEqual(['pro', 'urgent'])
  })
  it('adviceFor signale les interruptions (>= 3)', () => {
    const today = dayKey(new Date(2025, 5, 10))
    const days = lastDays(7, new Date(2025, 5, 10, 20))
    const sessions = [1, 2, 3].map((h) => ({ kind: 'interrupt', actualSec: 0, at: at(2025, 6, 10, 8 + h) }))
    const advices = adviceFor({ tasks: [], sessions, days, today, shutdownDays: [today, days[5]] })
    expect(advices.some((a) => a.text.includes('3 interruptions'))).toBe(true)
  })
})

describe('v3 : compteurs, tendance, tri, markdown', () => {
  it('checkState mode bool vs compteur', () => {
    expect(checkState({ target: 0 }, { done: true }).mode).toBe('bool')
    expect(checkState({ target: 0 }, { done: true }).done).toBe(true)
    const c = checkState({ target: 8 }, { done: false, count: 3 })
    expect(c).toEqual({ mode: 'count', done: false, count: 3, target: 8 })
    expect(checkState({ target: 8 }, { done: true, count: 8 }).done).toBe(true)
    expect(checkState({ target: 8 }, undefined).count).toBe(0)
    expect(checkState({ target: 8 }, { done: false, count: -2 }).count).toBe(0)
  })
  it('weekTrend compare 7 jours vs 7 précédents', () => {
    const now = new Date(2025, 5, 16, 12)
    const sessions = [
      { kind: 'focus', actualSec: 6000, at: at(2025, 6, 10, 9) },
      { kind: 'focus', actualSec: 12000, at: at(2025, 6, 12, 9) }
    ]
    const t = weekTrend(sessions, now)
    expect(t).toEqual({ thisMin: 300, prevMin: 0, pct: null })
    const sessions2 = [
      { kind: 'focus', actualSec: 6000, at: at(2025, 6, 3, 9) },
      { kind: 'focus', actualSec: 6000, at: at(2025, 6, 12, 9) }
    ]
    const t2 = weekTrend(sessions2, now)
    expect(t2).toEqual({ thisMin: 100, prevMin: 100, pct: 0 })
  })
  it('sortTasks', () => {
    const tasks = [
      { title: 'b', createdAt: 2, due: '2025-06-20', value: 1, estMin: 10 },
      { title: 'a', createdAt: 1, due: '2025-06-10', value: 5, estMin: 60 },
      { title: 'c', createdAt: 3, due: null, value: 3, estMin: 30 }
    ]
    expect(sortTasks(tasks, 'created', '2025-06-10').map((t) => t.title)).toEqual(['a', 'b', 'c'])
    expect(sortTasks(tasks, 'due', '2025-06-10').map((t) => t.title)).toEqual(['a', 'b', 'c'])
    expect(sortTasks(tasks, 'value', '2025-06-10').map((t) => t.title)).toEqual(['a', 'c', 'b'])
    expect(sortTasks(tasks, 'est', '2025-06-10').map((t) => t.title)).toEqual(['a', 'c', 'b'])
  })
  it('filterTasks titre et tags', () => {
    const tasks = [{ title: 'Rapport Q3', tags: ['pro'] }, { title: 'Courses', tags: ['perso'] }]
    expect(filterTasks(tasks, 'rapport').map((t) => t.title)).toEqual(['Rapport Q3'])
    expect(filterTasks(tasks, '#perso').length).toBe(0)
    expect(filterTasks(tasks, 'perso').map((t) => t.title)).toEqual(['Courses'])
    expect(filterTasks(tasks, '').length).toBe(2)
  })
  it('reviewMarkdown produit un texte structuré', () => {
    const md = reviewMarkdown({
      weekStart: '2025-06-09',
      days: ['2025-06-09'],
      fb: [{ day: '2025-06-09', min: 45 }],
      eb: [{ day: '2025-06-09', avg: 4 }],
      ib: [{ day: '2025-06-09', n: 2 }],
      eva: { est: 60, act: 45 },
      paretoRows: [{ title: 'Rapport', value: 5, cum: 0.8 }],
      lines: ['Cette semaine : 45 min.'],
      trend: { thisMin: 45, prevMin: 90, pct: -50 }
    })
    expect(md).toContain('# Revue Cockpit — semaine du 2025-06-09')
    expect(md).toContain('-50 %')
    expect(md).toContain('45 min')
    expect(md).toContain('énergie 4/5')
    expect(md).toContain('2 interruption(s)')
    expect(md).toContain('Rapport — ★5 (80 % cumulé)')
    expect(md).toContain('45 min réelles pour 60 min prévus')
  })
})

describe('C2 : persistance du minuteur + grenouille', () => {
  const base = { mode: 'countdown' as const, running: true, label: 'Compte à rebours', remaining: 754, total: 1500, endAt: 1_000_000 + 754_000, plan: [], segIdx: 0, cycles: 0, phaseIdx: 0, taskId: 't1', chronoStart: 0 }
  it('snapTimer fige endAt (hors chrono) et chronoStart (chrono)', () => {
    const s1 = snapTimer(base, 1_000_000)
    expect(s1.endAt).toBe(base.endAt)
    expect(s1.chronoStart).toBe(0)
    const s2 = snapTimer({ ...base, mode: 'chrono', remaining: 0, endAt: 999 }, 5000)
    expect(s2.endAt).toBe(0)
    expect(s2.chronoStart).toBe(5000)
  })
  it('resumeTimer recalcule le restant depuis endAt, jamais négatif', () => {
    const snap = snapTimer(base, 1_000_000)
    const r1 = resumeTimer(snap, 1_000_000)
    expect(r1?.remaining).toBe(754)
    expect(r1?.expired).toBe(false)
    const r2 = resumeTimer(snap, 1_000_000 + 754_000)
    expect(r2?.remaining).toBe(0)
    expect(r2?.expired).toBe(true)
    const r3 = resumeTimer(snap, 1_000_000 + 999_000)
    expect(r3?.remaining).toBe(0)
  })
  it('resumeTimer chrono : écoulé depuis chronoStart ; null si arrêté', () => {
    const snap = snapTimer({ ...base, mode: 'chrono', remaining: 0, endAt: 0, chronoStart: 100 }, 100)
    expect(resumeTimer(snap, 100 + 65_000)?.remaining).toBe(65)
    expect(resumeTimer({ ...snap, running: false }, 99999)).toBeNull()
  })
  it('frogSuggestion : meilleure tâche ouverte (valeur, urgent, important), ignore done', () => {
    const tasks = [
      { id: 'a', title: 'A', col: 'done', value: 5, createdAt: 1 },
      { id: 'b', title: 'B', col: 'todo', value: 2, createdAt: 2 },
      { id: 'c', title: 'C', col: 'doing', value: 5, urgent: true, createdAt: 3 }
    ]
    expect(frogSuggestion(tasks)?.id).toBe('c')
    expect(frogSuggestion(tasks.filter((t) => t.col !== 'done' && t.id !== 'c'))?.id).toBe('b')
    expect(frogSuggestion([])).toBeNull()
    expect(frogSuggestion([{ id: 'x', title: 'X', col: 'done' }])).toBeNull()
  })
})

describe('C3 : dates naturelles + drag & drop kanban', () => {
  const today = '2025-06-10'
  const now = new Date(2025, 5, 10, 12)
  it('parseDueInput : aujourd’hui, demain, dans N jours', () => {
    expect(parseDueInput('aujourd’hui', today, now)).toBe('2025-06-10')
    expect(parseDueInput("aujourd'hui", today, now)).toBe('2025-06-10')
    expect(parseDueInput('demain', today, now)).toBe('2025-06-11')
    expect(parseDueInput('dans 3 jours', today, now)).toBe('2025-06-13')
    expect(parseDueInput('Dans 1 JOUR', today, now)).toBe('2025-06-11')
    expect(parseDueInput('  demain  ', today, now)).toBe('2025-06-11')
  })
  it('parseDueInput : jours de semaine (mardi 10/06/2025)', () => {
    expect(parseDueInput('mardi', today, now)).toBe('2025-06-10')
    expect(parseDueInput('vendredi', today, now)).toBe('2025-06-13')
    expect(parseDueInput('lundi', today, now)).toBe('2025-06-16')
    expect(parseDueInput('dimanche', today, now)).toBe('2025-06-15')
  })
  it('parseDueInput : JJ/MM, JJ/MM/AAAA, ISO, invalides', () => {
    expect(parseDueInput('25/12', today, now)).toBe('2025-12-25')
    expect(parseDueInput('01/01', today, now)).toBe('2026-01-01')
    expect(parseDueInput('25/12/2026', today, now)).toBe('2026-12-25')
    expect(parseDueInput('2025-06-15', today, now)).toBe('2025-06-15')
    expect(parseDueInput('15-06-2025', today, now)).toBe('2025-06-15')
    expect(parseDueInput('31/02/2025', today, now)).toBeNull()
    expect(parseDueInput('bidon', today, now)).toBeNull()
    expect(parseDueInput('', today, now)).toBeNull()
    expect(parseDueInput('   ', today, now)).toBeNull()
  })
  it('moveTask : déplacement inter-colonnes avec doneAt et réordonnancement', () => {
    const tasks = [
      { id: 'a', col: 'todo', order: 1024, doneAt: null },
      { id: 'b', col: 'todo', order: 2048, doneAt: null },
      { id: 'c', col: 'todo', order: 3072, doneAt: null }
    ]
    const r1 = moveTask(tasks, 'a', 'doing', 0, 1000)
    const a1 = r1.find((t) => t.id === 'a')!
    expect(a1.col).toBe('doing')
    expect(a1.order).toBe(1024)
    expect(a1.doneAt).toBeNull()
    expect(r1.find((t) => t.id === 'b')!.order).toBe(1024)
    expect(r1.find((t) => t.id === 'c')!.order).toBe(2048)
    const r2 = moveTask(tasks, 'c', 'done', 0, 2000)
    expect(r2.find((t) => t.id === 'c')!.doneAt).toBe(2000)
    const r3 = moveTask(tasks, 'unknown', 'todo', 0)
    expect(r3).toBe(tasks)
  })
  it('moveTask : réordonnancement intra-colonne persisté', () => {
    const tasks = [
      { id: 'a', col: 'todo', order: 1024, doneAt: null },
      { id: 'b', col: 'todo', order: 2048, doneAt: null },
      { id: 'c', col: 'todo', order: 3072, doneAt: null }
    ]
    const r = moveTask(tasks, 'c', 'todo', 0)
    expect(r.find((t) => t.id === 'c')!.order).toBe(1024)
    expect(r.find((t) => t.id === 'a')!.order).toBe(2048)
    expect(r.find((t) => t.id === 'b')!.order).toBe(3072)
    expect(sortTasks(r as never, 'order', today).map((t) => t.id)).toEqual(['c', 'a', 'b'])
    const r2 = moveTask(tasks, 'a', 'todo', 2)
    expect(sortTasks(r2 as never, 'order', today).map((t) => t.id)).toEqual(['b', 'c', 'a'])
  })
  it('sortTasks : mode « order » (Mon ordre) avec repli sur createdAt', () => {
    const tasks = [
      { title: 'x', createdAt: 3, order: 3072 },
      { title: 'y', createdAt: 1 },
      { title: 'z', createdAt: 2, order: 1024 }
    ]
    expect(sortTasks(tasks as never, 'order', today).map((t) => t.title)).toEqual(['y', 'z', 'x'])
  })
})

describe('C5 : navigation de semaines + heatmap', () => {
  it('addDaysKey / weekDaysOf', () => {
    expect(addDaysKey('2025-06-10', 1)).toBe('2025-06-11')
    expect(addDaysKey('2025-06-30', 3)).toBe('2025-07-03')
    expect(addDaysKey('2025-01-01', -1)).toBe('2024-12-31')
    expect(weekDaysOf('2025-06-09')).toEqual(['2025-06-09', '2025-06-10', '2025-06-11', '2025-06-12', '2025-06-13', '2025-06-14', '2025-06-15'])
  })
  it('weekTrendOf compare la semaine affichée à la précédente', () => {
    const sessions = [
      { kind: 'focus', actualSec: 6000, at: at(2025, 6, 10, 9) },
      { kind: 'focus', actualSec: 3000, at: at(2025, 6, 3, 9) }
    ]
    const t = weekTrendOf(sessions, '2025-06-09')
    expect(t).toEqual({ thisMin: 100, prevMin: 50, pct: 100 })
    const t2 = weekTrendOf(sessions, '2025-06-02')
    expect(t2).toEqual({ thisMin: 50, prevMin: 0, pct: null })
  })
  it('heatmapDays : n jours glissants terminant à endDay, focus uniquement', () => {
    const sessions = [
      { kind: 'focus', actualSec: 1800, at: at(2025, 6, 10, 9) },
      { kind: 'pause', actualSec: 9999, at: at(2025, 6, 10, 10) }
    ]
    const hm = heatmapDays(sessions, '2025-06-10', 7)
    expect(hm.length).toBe(7)
    expect(hm[6]).toEqual({ day: '2025-06-10', min: 30 })
    expect(hm[0]).toEqual({ day: '2025-06-04', min: 0 })
  })
  it('heatLevel 0..4 selon le ratio au max', () => {
    expect(heatLevel(0, 100)).toBe(0)
    expect(heatLevel(10, 100)).toBe(1)
    expect(heatLevel(30, 100)).toBe(2)
    expect(heatLevel(60, 100)).toBe(3)
    expect(heatLevel(90, 100)).toBe(4)
    expect(heatLevel(50, 0)).toBe(0)
  })
})

describe('C6 : palette de commandes (flou)', () => {
  it('fuzzyScore : sous-séquence, -1 si pas de match, insensible casse/accents', () => {
    expect(fuzzyScore('kanb', 'Vue Kanban')).toBeGreaterThanOrEqual(0)
    expect(fuzzyScore('KANB', 'vue kanban')).toBeGreaterThanOrEqual(0)
    expect(fuzzyScore('revu', '📊 Vue Revue')).toBeGreaterThanOrEqual(0)
    expect(fuzzyScore('zzz', 'Vue Kanban')).toBe(-1)
    expect(fuzzyScore('', 'x')).toBe(0)
  })
  it('fuzzyRank : filtre + trie par pertinence, requête vide = tout', () => {
    const items = ['Vue Kanban', 'Vue Matrice', 'Vue Revue', 'Créer une tâche', 'Démarrer un Pomodoro']
    expect(fuzzyRank('kanb', items, (x) => x).length).toBe(1)
    expect(fuzzyRank('kanb', items, (x) => x)[0]).toBe('Vue Kanban')
    expect(fuzzyRank('vue', items, (x) => x).length).toBe(3)
    expect(fuzzyRank('', items, (x) => x)).toEqual(items)
    expect(fuzzyRank('pomodoro', items, (x) => x)[0]).toBe('Démarrer un Pomodoro')
  })
})
