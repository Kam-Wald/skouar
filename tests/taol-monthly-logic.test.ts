// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

import { aggregateMonthly, fmtMoney, monthLabel, parseAmount, parseFrDate } from '../src/apps/taol/monthly'
import { keyOf, type Sheet } from '../src/apps/taol/logic'

const mkSheet = (cells: Sheet['cells']): Sheet => ({ id: 's', name: 'Budget', cells })

describe('L4 — Taol : agrégation mensuelle (logique pure)', () => {
  it('parseFrDate : JJ/MM/AAAA, AAAA-MM-JJ, serial Excel, invalides', () => {
    expect(parseFrDate('05/01/2025')).toBe(new Date(2025, 0, 5).getTime())
    expect(parseFrDate('2025-12-31')).toBe(new Date(2025, 11, 31).getTime())
    expect(parseFrDate(45658)).toBe(new Date(2025, 0, 1).getTime()) // serial Excel 01/01/2025
    expect(parseFrDate('pas une date')).toBeNull()
    expect(parseFrDate(undefined)).toBeNull()
    expect(parseFrDate(99999999)).toBeNull()
  })

  it('parseAmount : nombre, « 12,5 » (format fr), invalides', () => {
    expect(parseAmount(12.5)).toBe(12.5)
    expect(parseAmount('-30')).toBe(-30)
    expect(parseAmount('1 234,50')).toBe(1234.5)
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount(null)).toBeNull()
  })

  it('aggregateMonthly : totaux par mois, changement d’année, négatifs, lignes ignorées', () => {
    const cells: Sheet['cells'] = {
      [keyOf(0, 0)]: { v: 'Date' },
      [keyOf(1, 0)]: { v: 'Montant' },
      [keyOf(0, 1)]: { v: '15/12/2024' }, [keyOf(1, 1)]: { v: 100 },
      [keyOf(0, 2)]: { v: '02/01/2025' }, [keyOf(1, 2)]: { v: -40 },
      [keyOf(0, 3)]: { v: '20/01/2025' }, [keyOf(1, 3)]: { v: '60,5' },
      [keyOf(0, 4)]: { v: 'invalide' }, [keyOf(1, 4)]: { v: 10 },
      [keyOf(0, 5)]: { v: '10/02/2025' }, [keyOf(1, 5)]: { v: 'abc' },
      [keyOf(0, 6)]: { v: '28/02/2025' }, [keyOf(1, 6)]: { v: 7 }
    }
    const r = aggregateMonthly(mkSheet(cells), 0, 1)
    expect(r.months.map((m) => m.key)).toEqual(['2024-12', '2025-01', '2025-02'])
    expect(r.months[0].total).toBe(100)
    expect(r.months[1].total).toBeCloseTo(20.5)
    expect(r.months[1].rows).toEqual([2, 3])
    expect(r.months[2].total).toBe(7)
    expect(r.ignored).toEqual([
      { row: 4, reason: 'date invalide' },
      { row: 5, reason: 'montant invalide' }
    ])
    expect(r.dateColLabel).toBe('Date')
    expect(r.amountColLabel).toBe('Montant')
    expect(monthLabel('2025-01')).toContain('2025')
    expect(fmtMoney(20.5)).toContain('20,50')
  })
})

describe('L4 — panneau mensuel (smoke jsdom)', () => {
  it('sélection de colonnes, boutons de mois au clavier/clic, tableau des lignes, effacer le filtre', async () => {
    const cells: Sheet['cells'] = {
      [keyOf(0, 0)]: { v: 'Date' },
      [keyOf(1, 0)]: { v: 'Montant' },
      [keyOf(0, 1)]: { v: '10/03/2025' }, [keyOf(1, 1)]: { v: 50 },
      [keyOf(0, 2)]: { v: '12/03/2025' }, [keyOf(1, 2)]: { v: 25 }
    }
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const MonthlyPanel = (await import('../src/apps/taol/parts/MonthlyPanel')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MonthlyPanel, { sheet: mkSheet(cells), onClose: () => {} }))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 300))
    })
    expect(div.textContent).toContain('Totaux mensuels')
    const monthBtn = Array.from(div.querySelectorAll('.tl-month-btn')).find((b) => b.textContent?.includes('2025')) as HTMLButtonElement
    expect(monthBtn).toBeTruthy()
    expect(monthBtn.textContent).toContain('75,00')
    await React.act(async () => {
      monthBtn.click()
      await new Promise((r) => setTimeout(r, 80))
    })
    expect(monthBtn.getAttribute('aria-pressed')).toBe('true')
    const table = div.querySelector('.tl-monthly-rows')
    expect(table).toBeTruthy()
    expect(table!.textContent).toContain('2 ligne')
    expect(table!.textContent).toContain('10/03/2025')
    const clear = Array.from(div.querySelectorAll('button')).find((b) => b.textContent?.includes('Effacer le filtre')) as HTMLButtonElement
    await React.act(async () => {
      clear.click()
      await new Promise((r) => setTimeout(r, 80))
    })
    expect(div.querySelector('.tl-monthly-rows')).toBeNull()
    root.unmount()
    div.remove()
  })
})
