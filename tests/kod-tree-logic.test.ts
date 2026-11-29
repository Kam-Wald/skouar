// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { db, deleteProjectCascade, type KodNode } from '../src/apps/kod/store'
import { buildTree, canMove, descendantsOf, isDescendantOf, makeNode, nameError, pathOf, trashIds } from '../src/apps/kod/tree'

const N = (id: string, parentId: string | null, name: string, kind: 'file' | 'dir' = 'file', extra: Partial<KodNode> = {}): KodNode => ({
  id, parentId, projectId: 'p1', name, kind, content: '', updatedAt: 1, ...extra
})

const nodes: KodNode[] = [
  N('d1', null, 'src', 'dir'),
  N('d2', 'd1', 'lib', 'dir'),
  N('f1', 'd2', 'app.ts'),
  N('f2', null, 'README.md'),
  N('f3', null, 'zeta.txt'),
  N('d3', null, 'docs', 'dir', { deleted: true })
]

describe('kod — arbre de fichiers (logique pure, CDC §4.A/4.B/4.E)', () => {
  it('buildTree : dossiers d’abord, tri fr, enfants imbriqués', () => {
    const tree = buildTree(nodes)
    expect(tree.map((n) => n.id)).toEqual(['d3', 'd1', 'f2', 'f3'])
    expect(tree[1].children.map((c) => c.id)).toEqual(['d2'])
    expect(tree[1].children[0].children.map((c) => c.id)).toEqual(['f1'])
    expect(tree[2].children).toEqual([])
  })

  it('descendantsOf / isDescendantOf : récursif', () => {
    expect(descendantsOf(nodes, 'd1').map((n) => n.id).sort()).toEqual(['d2', 'f1'])
    expect(descendantsOf(nodes, 'f2')).toEqual([])
    expect(isDescendantOf(nodes, 'd1', 'f1')).toBe(true)
    expect(isDescendantOf(nodes, 'd1', 'd1')).toBe(false)
    expect(isDescendantOf(nodes, 'd2', 'd1')).toBe(false)
  })

  it('canMove : racine ok, pas dans soi-même ni un descendant ni un fichier ni un dossier supprimé', () => {
    expect(canMove(nodes, 'f2', null)).toBe(true)
    expect(canMove(nodes, 'd1', 'd1')).toBe(false)
    expect(canMove(nodes, 'd1', 'd2')).toBe(false)
    expect(canMove(nodes, 'f2', 'f3')).toBe(false)
    expect(canMove(nodes, 'f2', 'd3')).toBe(false)
    expect(canMove(nodes, 'f2', 'd1')).toBe(true)
    expect(canMove(nodes, 'f2', 'inconnu')).toBe(false)
  })

  it('pathOf : chemins complets, racine = /nom, inconnu = chaîne vide', () => {
    expect(pathOf(nodes, 'f1')).toBe('/src/lib/app.ts')
    expect(pathOf(nodes, 'f2')).toBe('/README.md')
    expect(pathOf(nodes, 'd1')).toBe('/src')
    expect(pathOf(nodes, 'nope')).toBe('')
  })

  it('nameError : vide, invalide, doublon insensible à la casse, ok ailleurs, renommage de soi', () => {
    expect(nameError(nodes, null, '')).toBe('Nom requis')
    expect(nameError(nodes, null, '   ')).toBe('Nom requis')
    expect(nameError(nodes, null, '..')).toBe('Nom invalide')
    expect(nameError(nodes, null, 'readme.md')).toContain('existe déjà')
    expect(nameError(nodes, 'd1', 'README.md')).toBeNull()
    expect(nameError(nodes, null, 'readme.md', 'f2')).toBeNull()
    expect(nameError(nodes, null, 'nouveau.txt')).toBeNull()
  })

  it('makeNode : uid généré, nom assaini, champs par défaut', () => {
    const n = makeNode('p1', 'd1', 'file', 'a/b:c?.txt', 'x')
    expect(n.id).toBeTruthy()
    expect(n.name).toBe('a_b_c_.txt')
    expect(n.kind).toBe('file')
    expect(n.parentId).toBe('d1')
    expect(n.projectId).toBe('p1')
    expect(n.content).toBe('x')
    expect(n.deleted).toBeUndefined()
  })

  it('trashIds : récursif (dossier + tout son contenu), fichier seul, inconnu', () => {
    expect(trashIds(nodes, 'd1').sort()).toEqual(['d1', 'd2', 'f1'])
    expect(trashIds(nodes, 'f2')).toEqual(['f2'])
    expect(trashIds(nodes, 'nope')).toEqual([])
  })
})

describe('kod — deleteProjectCascade (CDC §4.A, suppression projet)', () => {
  it('emporte nœuds + versions + commits + branches du projet, laisse l’autre projet intact', async () => {
    await db.table('projects').clear()
    await db.table('nodes').clear()
    await db.table('versions').clear()
    await db.table('commits').clear()
    await db.table('branches').clear()
    await db.table('projects').bulkPut([
      { id: 'p1', name: 'A', createdAt: 1 },
      { id: 'p2', name: 'B', createdAt: 2 }
    ])
    await db.table('nodes').bulkPut([
      N('n1', null, 'a.ts', 'file', { projectId: 'p1' }),
      N('n2', null, 'b.ts', 'file', { projectId: 'p2' })
    ])
    await db.table('versions').bulkPut([
      { id: 'v1', nodeId: 'n1', content: 'x', createdAt: 1 },
      { id: 'v2', nodeId: 'n2', content: 'y', createdAt: 1 }
    ])
    await db.table('commits').bulkPut([
      { id: 'c1', projectId: 'p1', branch: 'main', message: 'm', files: {}, createdAt: 1 },
      { id: 'c2', projectId: 'p2', branch: 'main', message: 'm', files: {}, createdAt: 1 }
    ])
    await db.table('branches').bulkPut([
      { id: 'b1', projectId: 'p1', name: 'main', createdAt: 1 },
      { id: 'b2', projectId: 'p2', name: 'main', createdAt: 1 }
    ])
    await deleteProjectCascade('p1')
    expect(await db.table('projects').get('p1')).toBeUndefined()
    expect(await db.table('projects').get('p2')).toBeTruthy()
    expect((await db.table('nodes').toArray()).map((n) => n.id)).toEqual(['n2'])
    expect((await db.table('versions').toArray()).map((v) => v.id)).toEqual(['v2'])
    expect((await db.table('commits').toArray()).map((c) => c.id)).toEqual(['c2'])
    expect((await db.table('branches').toArray()).map((b) => b.id)).toEqual(['b2'])
  })
})
