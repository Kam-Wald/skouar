// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { pushVersion, diffWords, diffTokens, VER_MAX, PRE_RESTORE_LABEL } from '../src/apps/skrid/versions'
import * as store from '../src/apps/skrid/store'

describe('skrid versions.ts (pur, CDC 4.D)', () => {
  it('pushVersion : rotation à 50, garde les plus récentes', () => {
    let list: ReturnType<typeof pushVersion> = []
    for (let i = 0; i < VER_MAX + 10; i++) list = pushVersion(list, { at: i, title: `v${i}`, content: `<p>${i}</p>` })
    expect(list.length).toBe(VER_MAX)
    expect(list[list.length - 1].at).toBe(VER_MAX + 9)
    expect(list[0].at).toBe(10)
  })

  it('diffWords : mots ajoutés / retirés (multiset)', () => {
    const d = diffWords('<p>a b c</p>', '<p>a c d e</p>')
    expect(d.removed).toEqual(['b'])
    expect(d.added).toEqual(['d', 'e'])
    expect(d.removedCount).toBe(1)
    expect(d.addedCount).toBe(2)
    const same = diffWords('<p>un deux</p>', '<p>un deux</p>')
    expect(same.addedCount).toBe(0)
    expect(same.removedCount).toBe(0)
  })

  it('diffTokens : séquence same/del/add (LCS mots)', () => {
    const t = diffTokens('<p>le chat dort</p>', '<p>le chien dort fort</p>')
    expect(t.map((x) => x.kind).join(',')).toBe('same,del,add,same,add')
    expect(t.map((x) => x.t).join(' ')).toBe('le chat chien dort fort')
  })

  it('label avant restauration', () => {
    expect(PRE_RESTORE_LABEL).toBe('avant restauration')
  })
})

describe('skrid store — versions persistées (kv ver:<id>, CDC 4.D)', () => {
  beforeEach(async () => {
    await store.clearAll()
  })

  it('push/load/save versions + rotation persistée', async () => {
    expect(await store.loadVersions('d1')).toEqual([])
    await store.pushVersion('d1', 'Chapitre 1', '<p>v1</p>')
    await store.pushVersion('d1', 'Chapitre 1', '<p>v2</p>')
    const list = await store.loadVersions('d1')
    expect(list.length).toBe(2)
    expect(list[1].content).toBe('<p>v2</p>')
    for (let i = 0; i < 60; i++) await store.pushVersion('d1', 't', `<p>${i}</p>`)
    expect((await store.loadVersions('d1')).length).toBe(VER_MAX)
  })

  it('snapshot avant restauration : kv ver:pre:<id>, hors quota (slot unique)', async () => {
    expect(await store.loadPreRestore('d9')).toBeNull()
    await store.savePreRestore('d9', { at: 1, title: 't', content: '<p>avant</p>', label: PRE_RESTORE_LABEL })
    await store.savePreRestore('d9', { at: 2, title: 't', content: '<p>avant2</p>', label: PRE_RESTORE_LABEL })
    const pre = await store.loadPreRestore('d9')
    expect(pre?.content).toBe('<p>avant2</p>')
    expect(pre?.label).toBe(PRE_RESTORE_LABEL)
    expect((await store.loadVersions('d9')).length).toBe(0)
  })
})
