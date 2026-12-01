// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { zipFiles, unzipFiles, entryText } from '../src/shared/zip'
import { convertZipContents } from '../src/apps/tassou/engine'
import { DEFAULT_CAPS } from '../src/apps/tassou/matrix'
import { USE_CASES, BUILTIN_PROFILES } from '../src/apps/tassou/profiles'

describe('Tassou — lot 4 : conversion du contenu d’un ZIP', () => {
  it('convertit les entrées compatibles, préserve les sous-dossiers, exclut le reste', async () => {
    const src = await zipFiles([
      { name: 'data/table.csv', data: 'id;nom\n00123;Café\n' },
      { name: 'docs/note.txt', data: 'bonjour\n' },
      { name: 'bin/blob.bin', data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) }
    ])
    const file = new File([src], 'lot.zip', { type: 'application/zip' })
    const r = await convertZipContents(file, { quality: 'balanced' }, { ...DEFAULT_CAPS, mp3Encode: true })
    const entries = await unzipFiles(r.blob)
    const names = entries.map((e) => e.name).sort()
    expect(names).toEqual(['data/table.json', 'docs/note.md'])
    const json = JSON.parse(entryText(entries.find((e) => e.name === 'data/table.json')!))
    expect(json[0]).toEqual({ id: '00123', nom: 'Café' })
    expect(r.info).toContain('2 converti(s)')
    expect(r.info).toContain('exclu')
  })
})

describe('Tassou — lot 4 : cas d’usage', () => {
  it('4 intentions mappées vers des profils existants', () => {
    expect(USE_CASES).toHaveLength(4)
    for (const u of USE_CASES) expect(BUILTIN_PROFILES.some((p) => p.id === u.profileId)).toBe(true)
  })
})
