import { describe, it, expect } from 'vitest'
import {
  DAY,
  PERIODS,
  customKindAlert,
  kindsOf,
  periodOf,
  pointsInPeriod,
  signalForAlertKind,
  type WeightPoint
} from '../src/apps/suricate/logic'

describe('Suricate — SU3 logique pure (périodes, indicateurs, signaux)', () => {
  const now = Date.now()
  const pts: WeightPoint[] = [
    { at: now - 400 * DAY, value: 5.2 },
    { at: now - 100 * DAY, value: 5.0 },
    { at: now - 10 * DAY, value: 4.9 },
    { at: now - 1 * DAY, value: 4.6 }
  ]

  it('PERIODS : 4 périodes, tout en dernier, days=0 = tout', () => {
    expect(PERIODS.map((p) => p.id)).toEqual(['1m', '3m', '1a', 'tout'])
    expect(PERIODS[3].days).toBe(0)
    expect(periodOf('inconnu').id).toBe('tout')
    expect(periodOf('3m').label).toBe('3 mois')
  })

  it('pointsInPeriod filtre selon la fenêtre', () => {
    expect(pointsInPeriod(pts, 'tout', now)).toHaveLength(4)
    expect(pointsInPeriod(pts, '1m', now)).toHaveLength(2)
    expect(pointsInPeriod(pts, '3m', now)).toHaveLength(2)
    expect(pointsInPeriod(pts, '1a', now)).toHaveLength(3)
  })

  it('kindsOf : poids d’abord, puis indicateurs perso, puis kinds observés', () => {
    const animal = { customKinds: [{ name: 'Tour de cou', unit: 'cm', ref: 30, alertPct: 5 }] }
    const kinds = kindsOf(animal, [{ kind: 'poids' }, { kind: 'Tour de cou' }, { kind: 'Sommeil' }])
    expect(kinds.map((k) => k.kind)).toEqual(['poids', 'Tour de cou', 'Sommeil'])
    expect(kinds[0].label).toBe('poids (kg)')
    expect(kinds[1].label).toBe('Tour de cou (cm)')
    expect(kinds[1].ref).toBe(30)
    expect(kinds[1].alertPct).toBe(5)
    expect(kindsOf(null, []).map((k) => k.kind)).toEqual(['poids'])
  })

  it('signalForAlertKind retrouve le signal brutale / cumulée', () => {
    const alerts = [
      { signal: 'Perte de poids brutale', delay: 'Aujourd’hui', meaning: 'm' },
      { signal: 'Perte de poids cumulée', delay: 'Dans les jours', meaning: 'm' }
    ]
    expect(signalForAlertKind(alerts, 'sudden')?.signal).toBe('Perte de poids brutale')
    expect(signalForAlertKind(alerts, 'cumulative')?.signal).toBe('Perte de poids cumulée')
    expect(signalForAlertKind([], 'sudden')).toBeNull()
  })

  it('customKindAlert : seuil propre, alerte si prev ou cumul franchit -alertPct', () => {
    const k = { name: 'Tour de cou', ref: 30, alertPct: 5 }
    expect(customKindAlert(29, k, { at: now - DAY, value: 30 }, [{ at: now - DAY, value: 30 }, { at: now, value: 29 }])).toBeNull()
    const al = customKindAlert(28, k, { at: now - DAY, value: 30 }, [{ at: now - DAY, value: 30 }, { at: now, value: 28 }])
    expect(al?.kind).toBe('sudden')
    expect(Math.abs(al!.pct)).toBeGreaterThanOrEqual(5)
    expect(customKindAlert(28, { name: 'x' }, undefined, [])).toBeNull()
    expect(customKindAlert(28, { name: 'x', ref: 30 }, undefined, [])).toBeNull()
  })
})
