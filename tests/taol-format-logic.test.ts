// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import type { Sheet, Workbook } from '../src/apps/taol/logic'
import 'fake-indexeddb/auto'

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

beforeEach(() => {
  localStorage.clear()
})

const mkWb = (cells: Sheet['cells'], extra: Partial<Sheet> = {}): { sh: Sheet; wb: Workbook } => {
  const sh: Sheet = { id: 's1', name: 'F', cells, ...extra }
  const wb: Workbook = { id: 'w1', name: 'T', createdAt: 0, updatedAt: 0, sheets: [sh], activeSheetId: 's1', activeCell: 'A1' }
  return { sh, wb }
}

describe('Taol — mise en forme (logique pure, CDC §9.A/§9.B/§9.D/§9.E/§9.F)', () => {
  it('textCss / borderCss : style cellule → propriétés CSS', async () => {
    const { textCss, borderCss } = await import('../src/apps/taol/format')
    expect(textCss(undefined)).toEqual({})
    expect(textCss({ bold: true, italic: true, underline: true, fontFamily: 'Inter', fontSize: 20, color: '#dc2626', bg: '#fee2e2', align: 'right' })).toEqual({
      fontWeight: 'bold',
      fontStyle: 'italic',
      textDecoration: 'underline',
      fontFamily: 'Inter',
      fontSize: '20px',
      color: '#dc2626',
      backgroundColor: '#fee2e2',
      textAlign: 'right'
    })
    expect(borderCss(undefined)).toEqual({})
    expect(borderCss({ t: { w: 2, style: 'dashed', color: '#000' }, l: { w: 1 } })).toEqual({
      borderTop: '2px dashed #000',
      borderLeft: '1px solid'
    })
  })

  it('fmtWithStyle : formats de nombre riches (§9.B)', async () => {
    const { fmtWithStyle } = await import('../src/apps/taol/logic')
    expect(fmtWithStyle(15, { numFmt: 'percent' })).toMatch(/^1.500 %$/)
    expect(fmtWithStyle(15, { numFmt: 'percent', decimals: 1 })).toMatch(/^1.500,0 %$/)
    expect(fmtWithStyle(15, { numFmt: 'euro' })).toBe('15,00 €')
    expect(fmtWithStyle(15.456, { numFmt: 'number', decimals: 3 })).toBe('15,456')
    expect(fmtWithStyle(15.456, { numFmt: 'integer' })).toBe('15')
    expect(fmtWithStyle(15.5, undefined)).toBe('15.5')
    expect(fmtWithStyle(true, undefined)).toBe('VRAI')
    expect(fmtWithStyle('abc', { numFmt: 'text' })).toBe('abc')
    expect(fmtWithStyle('2026-11-29', { numFmt: 'date' })).toBe('29/11/2026')
    expect(fmtWithStyle('29/11/2026', { numFmt: 'date' })).toBe('29/11/2026')
  })

  it('cfRuleAt / cfStyle : fond coloré et barre de données proportionnelle (§9.D)', async () => {
    const { cfRuleAt, cfStyle } = await import('../src/apps/taol/format')
    const { sh } = mkWb(
      { A1: { v: 5 }, A2: { v: 10 }, A3: { v: 20 } },
      { cf: [{ col: 0, op: '>', value: 8, bg: '#fee2e2', kind: 'bg' }, { box: { c1: 0, r1: 0, c2: 0, r2: 2 }, op: '>', value: 0, bg: '#bfdbfe', kind: 'databar' }] }
    )
    const r1 = cfRuleAt(sh, 0, 2)
    expect(r1?.kind).toBe('bg')
    expect(cfStyle(sh, r1!, 0, 2)).toEqual({ backgroundColor: '#fee2e2' })
    expect(cfRuleAt(sh, 0, 0)?.kind).toBe('databar')
    expect(cfRuleAt(sh, 0, 1)).toBeDefined()
    const r2 = sh.cf![1]
    expect(cfStyle(sh, r2, 0, 0)).toEqual({ background: 'linear-gradient(to right, #bfdbfe 0%, #bfdbfe 25%, transparent 25%)' })
    expect(cfStyle(sh, r2, 0, 2)).toEqual({ background: 'linear-gradient(to right, #bfdbfe 0%, #bfdbfe 100%, transparent 100%)' })
  })

  it('sparkPct : barre proportionnelle à la colonne (§9.C)', async () => {
    const { sparkPct } = await import('../src/apps/taol/format')
    const { sh } = mkWb({ B1: { v: 5 }, B2: { v: 10 }, B3: { v: -20 } })
    expect(sparkPct(sh, 1, 10)).toBe(50)
    expect(sparkPct(sh, 1, -20)).toBe(100)
    expect(sparkPct(sh, 1, 5)).toBe(25)
    const empty = mkWb({}).sh
    expect(sparkPct(empty, 0, 1)).toBeNull()
  })

  it('QUICK_STYLES : 5 styles rapides avec patch complet (§9.E)', async () => {
    const { QUICK_STYLES } = await import('../src/apps/taol/format')
    expect(QUICK_STYLES.map((q) => q.label)).toEqual(['Titre', 'En-tête de tableau', 'Total', 'Chiffre-clé', 'Alerte'])
    for (const q of QUICK_STYLES) expect(Object.keys(q.patch).length).toBeGreaterThan(0)
  })

  it('loadGridFont / saveGridFont : police de grille persistée, taille bornée 8–24 (§9.F)', async () => {
    const { loadGridFont, saveGridFont, GRID_FONTS, GRID_FONT_KEY, GRID_FONT_SIZE_KEY } = await import('../src/apps/taol/format')
    expect(loadGridFont()).toEqual({ family: '', size: 13 })
    saveGridFont("'JetBrains Mono', monospace", 16)
    expect(localStorage.getItem(GRID_FONT_KEY)).toBe("'JetBrains Mono', monospace")
    expect(loadGridFont()).toEqual({ family: "'JetBrains Mono', monospace", size: 16 })
    saveGridFont('', 99)
    expect(localStorage.getItem(GRID_FONT_KEY)).toBeNull()
    expect(loadGridFont().size).toBe(24)
    expect(GRID_FONTS.length).toBeGreaterThanOrEqual(5)
  })
})
