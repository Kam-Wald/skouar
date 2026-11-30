// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import type { Workbook } from '../src/apps/taol/logic'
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

const mkWb = (): Workbook => ({
  id: 'w1',
  name: 'Classeur 1',
  sheets: [{ id: 's1', name: 'Feuil 1', cells: { A1: { v: 'Ana' }, B2: { v: 15 }, B4: { f: 'MOYENNE(B2:B3)' } } }],
  activeSheetId: 's1',
  activeCell: 'A1',
  createdAt: 1,
  updatedAt: 2
})

describe('Taol — classeurs : export/import JSON, diff de versions, CSV FR (logique pure, CDC §11.E/§4.D/§11.A/§11.B)', () => {
  it('serializeWorkbook / parseWorkbookFile : aller-retour, nouvel id à l’import, rejet des fichiers invalides', async () => {
    const { serializeWorkbook, parseWorkbookFile } = await import('../src/apps/taol/wbfile')
    const wb = mkWb()
    const text = serializeWorkbook(wb)
    const back = parseWorkbookFile(text)
    expect(back.id).not.toBe('w1')
    expect(back.name).toBe('Classeur 1')
    expect(back.sheets[0].cells.B4?.f).toBe('MOYENNE(B2:B3)')
    expect(() => parseWorkbookFile('pas du json')).toThrow('JSON invalide')
    expect(() => parseWorkbookFile('{"format":"autre","workbook":{}}')).toThrow('format non reconnu')
    expect(() => parseWorkbookFile(JSON.stringify({ format: 'skouar-taol-classeur', version: 1, workbook: { sheets: [] } }))).toThrow('classeur invalide')
  })

  it('diffWorkbooks : cellules modifiées avant/après (B4 : 13,5 → 14,2)', async () => {
    const { diffWorkbooks } = await import('../src/apps/taol/wbfile')
    const a = mkWb()
    const b = mkWb()
    b.sheets[0].cells.B2 = { v: 16 }
    const d = diffWorkbooks(a, b)
    expect(d).toEqual([{ sheet: 'Feuil 1', key: 'B2', before: '15', after: '16' }])
    b.sheets[0].cells.B4 = { f: 'MOYENNE(B2:B3)' }
    const d2 = diffWorkbooks(a, b)
    expect(d2.some((x) => x.key === 'B4')).toBe(false)
    b.sheets[0].cells.B4 = { v: 14.2 }
    const d3 = diffWorkbooks(a, b)
    expect(d3.find((x) => x.key === 'B4')).toEqual({ sheet: 'Feuil 1', key: 'B4', before: '=MOYENNE(B2:B3)', after: '14.2' })
  })

  it('csvParse : séparateur ; détecté, BOM ignoré, guillemets échappés ; séparateur , sinon', async () => {
    const { csvParse } = await import('../src/apps/taol/wbfile')
    const BOM = String.fromCharCode(0xfeff)
    expect(csvParse(`${BOM}Nom;Note\n"Ana; 1";15\n"dit ""oui""";12`)).toEqual([
      ['Nom', 'Note'],
      ['Ana; 1', '15'],
      ['dit "oui"', '12']
    ])
    expect(csvParse('a,b\n1.5,2')).toEqual([
      ['a', 'b'],
      ['1.5', '2']
    ])
  })

  it('csvToSheet : typage FR (nombres à virgule, dates), largeurs auto', async () => {
    const { csvToSheet } = await import('../src/apps/taol/wbfile')
    const sh = csvToSheet('Import', 'Élève;Note;Date\nAna;15,5;29/11/2026\nTom;12;2026-11-30')
    expect(sh.cells.A1?.v).toBe('Élève')
    expect(sh.cells.B2?.v).toBe(15.5)
    expect(sh.cells.C2?.s?.numFmt).toBe('date')
    expect(sh.cells.A3?.v).toBe('Tom')
    expect(sh.widths?.[0]).toBeGreaterThanOrEqual(40)
    expect(sh.widths?.[0]).toBeLessThanOrEqual(400)
  })

  it('csvExport : BOM UTF-8 + séparateur ; + virgule décimale + échappement (CDC §11.A)', async () => {
    const { csvExport } = await import('../src/apps/taol/logic')
    const sh = mkWb().sheets[0]
    sh.cells.B2 = { v: 13.5 }
    sh.cells.C1 = { v: 'a;b "x"' }
    const csv = csvExport(sh)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain(';13,5;')
    expect(csv).toContain('"a;b ""x"""')
  })

  it('safeFileName / csvFileName : noms de fichiers sûrs', async () => {
    const { safeFileName, csvFileName } = await import('../src/apps/taol/wbfile')
    expect(safeFileName('a/b:c*d?e"f<g>h|i')).toBe('a-b-c-d-e-f-g-h-i')
    expect(csvFileName('Feuil 1', 'csv')).toMatch(/^taol-Feuil 1-\d{4}-\d{2}-\d{2}\.csv$/)
  })
})
