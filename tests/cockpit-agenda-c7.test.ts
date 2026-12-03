// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import {
  addDays, addMonths, dayKeyOf, eventsOn, eventRemindersDue, groupByDay, monthGrid,
  occurrenceRemindersDue, occurrencesOn, parseIcs, tasksDueOn, toIcs, weekOf
} from '../src/apps/cockpit/agendaLogic'

describe('agendaLogic — C7', () => {
  it('monthGrid : 42 cases, lundi en première colonne', () => {
    const grid = monthGrid(2026, 0) // janvier 2026 commence un jeudi
    expect(grid).toHaveLength(42)
    expect(grid[0]).toBe('2025-12-29') // lundi
    expect(grid[0].slice(0, 7)).toBe('2025-12')
    expect(grid.includes('2026-01-01')).toBe(true)
    expect(new Set(grid).size).toBe(42)
  })

  it('addDays/addMonths gèrent les fins de mois et années', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonths(2026, 11, 1)).toEqual({ y: 2027, m: 0 })
    expect(addMonths(2026, 0, -1)).toEqual({ y: 2025, m: 11 })
  })

  it('weekOf : lundi → dimanche', () => {
    const w = weekOf('2026-01-15') // jeudi
    expect(w).toHaveLength(7)
    expect(w[0]).toBe('2026-01-12')
    expect(w[6]).toBe('2026-01-18')
  })

  it('groupByDay / tasksDueOn / eventsOn', () => {
    const tasks = [
      { id: 'a', title: 'Rapport', due: '2026-03-10', col: 'todo', color: '#f00' },
      { id: 'b', title: 'Fait', due: '2026-03-10', col: 'done' },
      { id: 'c', title: 'Sans date', due: null, col: 'todo' },
      { id: 'd', title: 'ISO', due: '2026-03-10T18:30:00.000Z', col: 'doing' }
    ]
    const due = tasksDueOn(tasks, '2026-03-10')
    expect(due.map((t) => t.id).sort()).toEqual(['a', 'd']) // 'done' exclu
    const byDay = groupByDay(tasks, (t) => t.due)
    expect(byDay.get('2026-03-10')).toHaveLength(3)
    const events = [
      { id: 'e1', title: 'RDV', start: '2026-03-10T09:00:00' },
      { id: 'e2', title: 'Long', start: '2026-03-09T09:00:00', end: '2026-03-11T09:00:00' }
    ]
    expect(eventsOn(events, '2026-03-10').map((e) => e.id).sort()).toEqual(['e1', 'e2'])
    expect(eventsOn(events, '2026-03-08')).toHaveLength(0)
  })

  it('eventRemindersDue : fenêtre [start - rappel, start[', () => {
    const start = new Date('2026-03-10T10:00:00').getTime()
    const ev = [{ id: 'e1', title: 'RDV', start: new Date(start).toISOString(), reminderMin: 15 }]
    const before = start - 16 * 60_000
    const inWindow = start - 10 * 60_000
    const after = start + 60_000
    expect(eventRemindersDue(ev, new Set(), before)).toHaveLength(0)
    expect(eventRemindersDue(ev, new Set(), inWindow)).toHaveLength(1)
    expect(eventRemindersDue(ev, new Set(['e1']), inWindow)).toHaveLength(0)
    expect(eventRemindersDue(ev, new Set(), after)).toHaveLength(0)
    expect(eventRemindersDue([{ ...ev[0], reminderMin: 0 }], new Set(), inWindow)).toHaveLength(0)
  })

  it('toIcs : VCALENDAR valide avec événements et échéances', () => {
    const ics = toIcs(
      [{ id: 'e1', title: 'Dentiste, anniv', start: '2026-03-10T09:00:00.000Z', end: null, allDay: false, note: 'apporter\ncarte' }],
      [{ id: 't1', title: 'Rapport', due: '2026-03-12', col: 'todo' }]
    )
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('VERSION:2.0')
    expect(ics).toContain('SUMMARY:Dentiste\\, anniv')
    expect(ics).toContain('DESCRIPTION:apporter\\ncarte')
    expect(ics).toContain('DTSTART:20260310T090000Z')
    expect(ics).toContain('DTSTART;VALUE=DATE:20260312')
    expect(ics.trim().endsWith('END:VCALENDAR')).toBe(true)
  })

  it('occurrencesOn : événement récurrent hebdomadaire', () => {
    // mardi 10 mars 2026, récurrent hebdo
    const ev = [{ id: 'r1', title: 'Sport', start: '2026-03-10T18:00:00', end: '2026-03-10T19:00:00', allDay: false, recurWeekly: true, note: '', reminderMin: 15 }]
    expect(occurrencesOn(ev, '2026-03-10').map((o) => o.occId)).toEqual(['r1#2026-03-10'])
    expect(occurrencesOn(ev, '2026-03-11')).toHaveLength(0) // mercredi
    const next = occurrencesOn(ev, '2026-03-17') // mardi suivant
    expect(next).toHaveLength(1)
    expect(new Date(next[0].start).getHours()).toBe(18)
    expect(next[0].end).toBeTruthy()
    expect(occurrencesOn(ev, '2026-03-03')).toHaveLength(0) // avant le départ
  })

  it('occurrenceRemindersDue : rappels des occurrences récurrentes', () => {
    const ev = [{ id: 'r1', title: 'Sport', start: '2026-03-10T18:00:00', end: null, allDay: false, recurWeekly: true, note: '', reminderMin: 15 }]
    const start = new Date('2026-03-17T18:00:00').getTime() // occurrence du 17/03
    const inWindow = start - 10 * 60_000
    // le 17 mars à 17h50
    const due = occurrenceRemindersDue(ev, new Set(), new Date('2026-03-17T17:50:00').getTime())
    expect(due).toHaveLength(1)
    expect(due[0].occId).toBe('r1#2026-03-17')
    expect(occurrenceRemindersDue(ev, new Set(['r1#2026-03-17']), new Date('2026-03-17T17:50:00').getTime())).toHaveLength(0)
  })

  it('parseIcs : importe des VEVENT (date, datetime UTC, échappes, lignes repliées)', () => {
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0',
      'BEGIN:VEVENT', 'UID:a@x', 'DTSTART;VALUE=DATE:20260312', 'SUMMARY:Anniversaire\, Marie', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b@x', 'DTSTART:20260310T090000Z', 'DTEND:20260310T100000Z', 'SUMMARY:Dentiste', 'DESCRIPTION:apporter\\nla carte', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:c@x', 'DTSTART:20260311T140000', 'SUMMARY:Note longue qui se replie sur', '  la ligne suivante', 'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n')
    const evs = parseIcs(ics)
    expect(evs).toHaveLength(3)
    expect(evs[0].allDay).toBe(true)
    expect(evs[0].title).toBe('Anniversaire, Marie')
    expect(evs[0].start).toBe(new Date(2026, 2, 12, 0, 0, 0, 0).toISOString())
    expect(evs[1].start).toBe('2026-03-10T09:00:00.000Z')
    expect(evs[1].end).toBe('2026-03-10T10:00:00.000Z')
    expect(evs[1].note).toBe('apporter' + String.fromCharCode(10) + 'la carte')
    expect(evs[2].title).toBe('Note longue qui se replie sur la ligne suivante')
    expect(evs[2].allDay).toBe(false)
  })

  it('toIcs : RRULE pour les événements récurrents hebdo', () => {
    const ics = toIcs([{ id: 'r1', title: 'Sport', start: '2026-03-10T18:00:00.000Z', end: null, allDay: false, recurWeekly: true }], [])
    expect(ics).toContain('RRULE:FREQ=WEEKLY')
  })

  it('dayKeyOf : format local stable', () => {
    expect(dayKeyOf(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('store cockpit v3 — événements', () => {
  it('CRUD events + export/parse avec events', async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    const ev = { id: 'ev1', title: 'RDV', start: '2026-03-10T09:00:00.000Z', end: null, allDay: false, note: '', reminderMin: 15, createdAt: Date.now() }
    await store.putEvent(ev)
    expect((await store.listEvents()).map((e) => e.id)).toContain('ev1')
    const all = await store.exportAll()
    expect(all.events).toHaveLength(1)
    const parsed = store.parseCkExport(JSON.stringify(all))
    expect(parsed.events).toHaveLength(1)
    await store.delEvent('ev1')
    expect(await store.listEvents()).toHaveLength(0)
    // parse rejette un events invalide
    expect(() => store.parseCkExport(JSON.stringify({ ...all, events: [{ nope: 1 }] }))).toThrow()
  })
})
