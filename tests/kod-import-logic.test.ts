// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { IMPORT_MAX_BYTES, dedupeName, planImports } from '../src/apps/kod/importFiles'
import { fileToDataURL, fileToText } from '../src/apps/kod/lib'

describe('kod — import de fichiers (logique pure, CDC §4.C)', () => {
  it('IMPORT_MAX_BYTES = 8 Mo (limite globale pièces jointes)', () => {
    expect(IMPORT_MAX_BYTES).toBe(8 * 1024 * 1024)
  })

  it('dedupeName : nom libre conservé, doublon suffixé « (2) », « (3) »…, sans extension, insensible à la casse', () => {
    const taken = new Set(['app.ts', 'readme'])
    expect(dedupeName(taken, 'main.ts')).toBe('main.ts')
    expect(dedupeName(taken, 'APP.TS')).toBe('APP (2).TS')
    const taken2 = new Set(['app.ts', 'app (2).ts'])
    expect(dedupeName(taken2, 'app.ts')).toBe('app (3).ts')
    expect(dedupeName(taken, 'README')).toBe('README (2)')
    expect(dedupeName(new Set(), 'a/b:c.txt')).toBe('a_b_c.txt')
  })

  it('planImports : dédup dans le lot ET contre l’existant, > 8 Mo ignoré avec raison, image détectée, nom assaini', () => {
    const plans = planImports(
      [
        { name: 'app.ts', size: 10 },
        { name: 'app.ts', size: 10 },
        { name: 'pic.png', size: 100 },
        { name: 'big.bin', size: IMPORT_MAX_BYTES + 1 },
        { name: 'ok.txt', size: IMPORT_MAX_BYTES },
        { name: 'we/ird?.txt', size: 1 }
      ],
      ['app.ts']
    )
    expect(plans.map((p) => p.name)).toEqual(['app (2).ts', 'app (3).ts', 'pic.png', 'big.bin', 'ok.txt', 'we_ird_.txt'])
    expect(plans.map((p) => p.skipped)).toEqual([false, false, false, true, false, false])
    expect(plans[3].skipReason).toBe('> 8 Mo')
    expect(plans[2].image).toBe(true)
    expect(plans[0].image).toBe(false)
    expect(plans[4].skipped).toBe(false)
  })

  it('fileToText / fileToDataURL : lecture Blob via FileReader (compatible jsdom)', async () => {
    expect(await fileToText(new Blob(['const a = 1']))).toBe('const a = 1')
    const url = await fileToDataURL(new Blob(['x'], { type: 'image/png' }))
    expect(url.startsWith('data:image/png;base64,')).toBe(true)
  })
})
