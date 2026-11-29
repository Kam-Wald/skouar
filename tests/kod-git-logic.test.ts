// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { diffLines, DIFF_CELL_CAP } from '../src/apps/kod/diff'
import { gitDirtySet, planRestore, rotateVersions, VERSION_CAP, type GitFile } from '../src/apps/kod/history'
import { db, deleteBranch, getBranch, listBranches, listCommits, listVersions, pushVersion, saveBranch, saveCommit, setBranch, type KodCommit, type KodVersion } from '../src/apps/kod/store'

describe('kod — diff LCS (logique pure, CDC §11)', () => {
  it('diffLines : identique, ajout, suppression, reorder', () => {
    expect(diffLines('a\nb', 'a\nb').map((r) => r.type)).toEqual(['same', 'same'])
    const d = diffLines('a\nb\nc', 'a\nx\nc')
    expect(d).toEqual([
      { type: 'same', a: 1, b: 1, text: 'a' },
      { type: 'del', a: 2, b: 0, text: 'b' },
      { type: 'add', a: 0, b: 2, text: 'x' },
      { type: 'same', a: 3, b: 3, text: 'c' }
    ])
    expect(diffLines('', '')).toEqual([])
  })

  it('diffLines : fallback naïf au-delà du plafond de cellules', () => {
    const a = Array.from({ length: 1500 }, (_, i) => `a${i}`).join('\n')
    const b = Array.from({ length: 1400 }, (_, i) => `b${i}`).join('\n')
    expect(1500 * 1400).toBeGreaterThan(DIFF_CELL_CAP)
    const d = diffLines(a, b)
    expect(d.filter((r) => r.type === 'del').length).toBe(1500)
    expect(d.filter((r) => r.type === 'add').length).toBe(1400)
  })
})

describe('kod — historique + mini-git (logique pure, CDC §11/§12)', () => {
  it('rotateVersions : garde les 50 plus récentes', () => {
    const vs: KodVersion[] = Array.from({ length: 60 }, (_, i) => ({ id: `v${i}`, nodeId: 'n', content: String(i), createdAt: i }))
    const kept = rotateVersions(vs)
    expect(kept.length).toBe(VERSION_CAP)
    expect(kept[0].id).toBe('v59')
    expect(kept[49].id).toBe('v10')
  })

  it('gitDirtySet : sans commit → tout est « dirty » ; commit identique → rien ; modifié → badge ; commit à portée fichier', () => {
    const files: GitFile[] = [
      { id: 'a', name: '/a.ts', content: '1' },
      { id: 'b', name: '/b.ts', content: '2' }
    ]
    expect(gitDirtySet(files, [])).toEqual(new Set(['a', 'b']))
    const cAll: KodCommit = { id: 'c1', projectId: 'p', branch: 'main', message: 'm', files: { a: { name: '/a.ts', content: '1' }, b: { name: '/b.ts', content: '2' } }, createdAt: 1 }
    expect(gitDirtySet(files, [cAll])).toEqual(new Set())
    expect(gitDirtySet([{ ...files[0], content: '9' }, files[1]], [cAll])).toEqual(new Set(['a']))
    const cFile: KodCommit = { id: 'c2', projectId: 'p', branch: 'main', message: 'm', files: { a: { name: '/a.ts', content: '1' } }, createdAt: 2 }
    expect(gitDirtySet(files, [cFile])).toEqual(new Set(['b']))
    expect(gitDirtySet(files, [cAll, cFile])).toEqual(new Set())
  })

  it('planRestore : modifié/ajouté/supprimé + indicateur de perte', () => {
    const commit: KodCommit = {
      id: 'c1',
      projectId: 'p',
      branch: 'main',
      message: 'm',
      files: {
        a: { name: '/a.ts', content: 'old-a' },
        b: { name: '/b.ts', content: 'same-b' }
      },
      createdAt: 1
    }
    const cur: GitFile[] = [
      { id: 'a', name: '/a.ts', content: 'new-a' },
      { id: 'b', name: '/b.ts', content: 'same-b' },
      { id: 'c', name: '/c.ts', content: 'local-c' }
    ]
    const plan = planRestore(commit, cur)
    expect(plan.find((p) => p.id === 'a')).toEqual({ id: 'a', name: '/a.ts', kind: 'modifié', lost: true })
    expect(plan.find((p) => p.id === 'b')).toBeUndefined()
    expect(plan.find((p) => p.id === 'c')).toEqual({ id: 'c', name: '/c.ts', kind: 'supprimé', lost: true })
    const cur2: GitFile[] = [{ id: 'b', name: '/b.ts', content: 'same-b' }]
    expect(planRestore(commit, cur2).find((p) => p.id === 'a')?.kind).toBe('ajouté')
  })
})

describe('kod — store versions/commits/branches (CDC §11/§12/§19)', () => {
  it('pushVersion : rotation à 50, listVersions triée desc', async () => {
    await db.table('versions').clear()
    for (let i = 0; i < 55; i++) await pushVersion('n1', `c${i}`)
    const vs = await listVersions('n1')
    expect(vs.length).toBe(50)
    expect(vs[0].content).toBe('c54')
    expect(vs[49].content).toBe('c5')
    await pushVersion('n1', 'garde-fou', 'avant restauration')
    const vs2 = await listVersions('n1')
    expect(vs2[0].label).toBe('avant restauration')
    expect(vs2.length).toBe(50)
  })

  it('commits/branches : CRUD + filtre par branche, getBranch/setBranch en kv', async () => {
    await db.table('commits').clear()
    await db.table('branches').clear()
    await db.table('kv').clear()
    await saveCommit({ id: 'c1', projectId: 'p', branch: 'main', message: 'a', files: {}, createdAt: 1 })
    await saveCommit({ id: 'c2', projectId: 'p', branch: 'dev', message: 'b', files: {}, createdAt: 2 })
    expect((await listCommits('p')).length).toBe(2)
    expect((await listCommits('p', 'dev')).map((c) => c.id)).toEqual(['c2'])
    expect(await getBranch('p')).toBe('main')
    await setBranch('p', 'dev')
    expect(await getBranch('p')).toBe('dev')
    expect((await listBranches('p')).map((b) => b.name)).toEqual(['dev'])
    await saveBranch({ id: 'b1', projectId: 'p', name: 'main', createdAt: 1 })
    await deleteBranch('b1')
    expect((await listBranches('p')).map((b) => b.name)).toEqual(['dev'])
  })
})
