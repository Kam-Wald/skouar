// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import {
  DAY,
  DEFAULT_ALERTS,
  ageOf,
  criticalStreak,
  dayKey,
  deltaPct,
  dueReminders,
  groupByYear,
  measureAlert,
  nextOccurrence,
  relDate,
  searchAll,
  upcoming,
  weightTrend
} from '../src/apps/suricate/logic'
import * as store from '../src/apps/suricate/store'

const NOW = new Date('2025-06-15T12:00:00').getTime()

describe('suricate logic (pur, CDC §5/§6/§9)', () => {
  it('dayKey / relDate', () => {
    expect(dayKey(new Date('2025-01-05T08:00:00'))).toBe('2025-01-05')
    expect(relDate(NOW, NOW)).toBe('aujourd’hui')
    expect(relDate(NOW - DAY, NOW)).toBe('hier')
    expect(relDate(NOW - 3 * DAY, NOW)).toBe('il y a 3 jours')
    expect(relDate(NOW - 40 * DAY, NOW)).toMatch(/2025/)
  })

  it('ageOf : jours / mois / ans+mois', () => {
    expect(ageOf('2025-06-10T12:00:00', NOW)).toBe('5 jours')
    expect(ageOf('2025-02-15', NOW)).toBe('4 mois')
    expect(ageOf('2022-03-15', NOW)).toBe('3 ans 3 mois')
    expect(ageOf('2023-06-15', NOW)).toBe('2 ans')
    expect(ageOf('', NOW)).toBe('')
    expect(ageOf('pas-une-date', NOW)).toBe('')
  })

  it('deltaPct + weightTrend + measureAlert (seuils par défaut 5% / 10%)', () => {
    expect(deltaPct(9, 10)).toBeCloseTo(-10)
    const sa = measureAlert(9.4, 10, undefined, { at: NOW - DAY, value: 10 })
    expect(sa?.kind).toBe('sudden')
    expect(sa!.pct).toBeCloseTo(-6)
    expect(measureAlert(9.4, 10, undefined, { at: NOW - DAY, value: 9.5 })).toBeNull()
    const ca = measureAlert(8.9, 10, undefined, undefined, [{ at: NOW - 30 * DAY, value: 10 }])
    expect(ca?.kind).toBe('cumulative')
    expect(ca!.pct).toBeCloseTo(-11)
    expect(measureAlert(9.5, 10, undefined, undefined, [{ at: NOW - 30 * DAY, value: 10 }])).toBeNull()
    expect(measureAlert(9, undefined, undefined, undefined)).toBeNull()
    expect(measureAlert(9, 10, { suddenLossPct: 20, cumulativeLossPct: 30 }, { at: NOW - DAY, value: 10 })).toBeNull()
    expect(weightTrend([{ at: NOW - 20 * DAY, value: 10 }, { at: NOW, value: 10.5 }], 30, NOW)).toBe('up')
    expect(weightTrend([{ at: NOW - 20 * DAY, value: 10 }, { at: NOW, value: 9.4 }], 30, NOW)).toBe('down')
    expect(weightTrend([{ at: NOW - 20 * DAY, value: 10 }, { at: NOW, value: 10.05 }], 30, NOW)).toBe('stable')
    expect(weightTrend([{ at: NOW, value: 10 }], 30, NOW)).toBe('stable')
  })

  it('nextOccurrence : daily/weekly/monthly/yearly', () => {
    const base = new Date('2025-01-31T10:00:00').getTime()
    expect(nextOccurrence('daily', base)).toBe(base + DAY)
    expect(nextOccurrence('weekly', base)).toBe(base + 7 * DAY)
    expect(new Date(nextOccurrence('monthly', base)).getMonth()).toBe(2)
    expect(new Date(nextOccurrence('yearly', base)).getFullYear()).toBe(2026)
    expect(nextOccurrence('inconnu', base)).toBe(base)
  })

  it('upcoming : filtre à 15 jours, tri asc, inDays', () => {
    const items = [
      { id: 'a', label: 'Vaccin', nextAt: NOW + 3 * DAY },
      { id: 'b', label: 'Pesée', nextAt: NOW + 40 * DAY },
      { id: 'c', label: 'RDV', nextAt: NOW - 2 * DAY },
      { id: 'd', label: 'Tonte', nextAt: NOW + 10 * DAY }
    ]
    const u = upcoming(items, NOW, 15)
    expect(u.map((x) => x.id)).toEqual(['c', 'a', 'd'])
    expect(u[1].inDays).toBe(3)
  })

  it('dueReminders : fenêtre d’exécution', () => {
    const rs = [{ id: 'r1', at: NOW - 30 * 1000 }, { id: 'r2', at: NOW + 5000 }, { id: 'r3', at: NOW - 5 * 60000 }]
    expect(dueReminders(rs, NOW).map((r) => r.id)).toEqual(['r1'])
  })

  it('criticalStreak : jours consécutifs où le point critique est décoché', () => {
    const mk = (daysAgo: number, val: boolean) => ({ day: dayKey(new Date(NOW - daysAgo * DAY)), results: { i1: val } })
    const checks = [mk(0, false), mk(1, false), mk(2, true), mk(3, false)]
    expect(criticalStreak(checks, 'i1', NOW)).toBe(2)
    expect(criticalStreak([mk(0, true)], 'i1', NOW)).toBe(0)
  })

  it('groupByYear : années descendantes, items triés desc', () => {
    const items = [{ at: new Date('2024-05-01').getTime() }, { at: new Date('2025-01-01').getTime() }, { at: new Date('2024-12-01').getTime() }]
    const g = groupByYear(items)
    expect(g.map((x) => x.year)).toEqual([2025, 2024])
    expect(g[1].items.length).toBe(2)
  })

  it('DEFAULT_ALERTS : base « quand appeler » non vide, chaque entrée a signal/délai/signification', () => {
    expect(DEFAULT_ALERTS.length).toBeGreaterThanOrEqual(8)
    for (const a of DEFAULT_ALERTS) {
      expect(a.signal).toBeTruthy()
      expect(a.delay.toLowerCase()).toContain('appel')
      expect(a.meaning).toBeTruthy()
    }
  })

  it('searchAll : groupé par type, extrait autour de la correspondance, animal nommé', () => {
    const hits = searchAll('croquettes', {
      animals: [{ id: 'a1', name: 'Moustique' }],
      journals: [{ id: 'j1', animalId: 'a1', at: NOW, text: 'Il a adoré les croquettes ce soir' }],
      medEvents: [{ id: 'e1', animalId: 'a1', at: NOW, motive: 'visite annuelle', result: 'RAS' }],
      measures: [{ id: 'm1', animalId: 'a1', at: NOW, kind: 'poids', value: 8.2, note: 'stable' }],
      foods: [{ id: 'f1', animalId: 'a1', food: 'croquettes au poulet', effect: 'transit ok' }]
    })
    expect(hits.map((h) => h.type).sort()).toEqual(['Alimentation', 'Journal'])
    const j = hits.find((h) => h.type === 'Journal')!
    expect(j.animal).toBe('Moustique')
    expect(j.excerpt).toContain('croquettes')
    expect(searchAll('', { animals: [], journals: [], medEvents: [], measures: [], foods: [] })).toEqual([])
  })
})

describe('suricate store — schéma v1, seed, export/import (CDC §4)', () => {
  it('seed non destructif : alertes par défaut + checkItems généraux, une seule fois', async () => {
    await store.clearAll()
    await store.seedIfEmpty()
    const alerts = await store.listAll<store.SrAlert>('alerts')
    expect(alerts.length).toBe(DEFAULT_ALERTS.length)
    const items = await store.listAll<store.SrCheckItem>('checkItems')
    expect(items.length).toBeGreaterThanOrEqual(4)
    expect(items.some((i) => i.critical)).toBe(true)
    await store.put<store.SrAlert>('alerts', { id: 'x', scope: 'global', signal: ' perso', delay: 'd', meaning: 'm' })
    await store.seedIfEmpty()
    expect((await store.listAll<store.SrAlert>('alerts')).length).toBe(DEFAULT_ALERTS.length + 1)
    await store.clearAll()
  })

  it('exportAll / parseSuricateExport / importAll : remplacement total, validation stricte', async () => {
    await store.clearAll()
    await store.put<store.SrAnimal>('animals', { id: 'a1', name: 'Moustique', species: 'chat', createdAt: 1 })
    const exp = await store.exportAll()
    expect(exp.app).toBe('skouar-suricate')
    expect((exp.tables.animals as store.SrAnimal[]).length).toBe(1)
    const text = JSON.stringify(exp)
    const parsed = store.parseSuricateExport(text)
    expect(parsed.tables.animals.length).toBe(1)
    expect(() => store.parseSuricateExport('pas du json')).toThrow(/JSON/)
    expect(() => store.parseSuricateExport(JSON.stringify({ app: 'autre' }))).toThrow(/Suricate/)
    expect(() => store.parseSuricateExport(JSON.stringify({ app: 'skouar-suricate' }))).toThrow(/tables/)
    const bad = JSON.parse(text)
    delete bad.tables.reminders
    expect(() => store.parseSuricateExport(JSON.stringify(bad))).toThrow(/reminders/)
    await store.put<store.SrAnimal>('animals', { id: 'a2', name: 'Rex', species: 'chien', createdAt: 2 })
    await store.importAll(parsed)
    const after = await store.listAll<store.SrAnimal>('animals')
    expect(after.length).toBe(1)
    expect(after[0].name).toBe('Moustique')
    await store.clearAll()
  })
})
