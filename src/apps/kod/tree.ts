import { uid } from '../../shared/db'
import { safeFileName } from './lib'
import type { KodNode } from './store'

export interface TreeNode extends KodNode {
  children: TreeNode[]
}

export function buildTree(nodes: KodNode[], parentId: string | null = null): TreeNode[] {
  const byParent = new Map<string | null, KodNode[]>()
  for (const n of nodes) {
    const k = n.parentId ?? null
    const arr = byParent.get(k) ?? []
    arr.push(n)
    byParent.set(k, arr)
  }
  const build = (pid: string | null): TreeNode[] =>
    (byParent.get(pid) ?? [])
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'fr') : a.kind === 'dir' ? -1 : 1))
      .map((n) => ({ ...n, children: n.kind === 'dir' ? build(n.id) : [] }))
  return build(parentId)
}

export function descendantsOf(nodes: KodNode[], id: string): KodNode[] {
  const out: KodNode[] = []
  const walk = (pid: string): void => {
    for (const n of nodes.filter((x) => x.parentId === pid)) {
      out.push(n)
      if (n.kind === 'dir') walk(n.id)
    }
  }
  walk(id)
  return out
}

export function isDescendantOf(nodes: KodNode[], ancestorId: string, id: string): boolean {
  return descendantsOf(nodes, ancestorId).some((n) => n.id === id)
}

export function canMove(nodes: KodNode[], movingId: string, targetDirId: string | null): boolean {
  if (targetDirId === null) return true
  const target = nodes.find((n) => n.id === targetDirId)
  if (!target || target.kind !== 'dir' || target.deleted) return false
  if (target.id === movingId) return false
  return !isDescendantOf(nodes, movingId, target.id)
}

export function pathOf(nodes: KodNode[], id: string): string {
  const n = nodes.find((x) => x.id === id)
  if (!n) return ''
  if (n.parentId === null) return `/${n.name}`
  return `${pathOf(nodes, n.parentId)}/${n.name}`
}

export function nameError(nodes: KodNode[], parentId: string | null, rawName: string, exceptId?: string): string | null {
  const name = safeFileName(rawName)
  if (!rawName.trim()) return 'Nom requis'
  if (name === '.' || name === '..') return 'Nom invalide'
  const dup = nodes.some((n) => (n.parentId ?? null) === parentId && n.id !== exceptId && !n.deleted && n.name.toLowerCase() === name.toLowerCase())
  return dup ? `« ${name} » existe déjà ici` : null
}

export function makeNode(projectId: string, parentId: string | null, kind: 'file' | 'dir', name: string, content = ''): KodNode {
  return { id: uid(), parentId, projectId, name: safeFileName(name), kind, content, updatedAt: Date.now() }
}

export function trashIds(nodes: KodNode[], id: string): string[] {
  const n = nodes.find((x) => x.id === id)
  if (!n) return []
  return [n.id, ...descendantsOf(nodes, id).map((d) => d.id)]
}
