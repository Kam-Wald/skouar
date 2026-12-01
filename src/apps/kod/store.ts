import type { Transaction } from 'dexie'
import { createAppDb, kvOf, uid } from '../../shared/db'

export interface KodProject {
  id: string
  name: string
  createdAt: number
}

export interface KodNode {
  id: string
  parentId: string | null
  projectId: string
  name: string
  kind: 'file' | 'dir'
  content: string
  deleted?: boolean
  updatedAt: number
}

export interface KodVersion {
  id: string
  nodeId: string
  content: string
  createdAt: number
  label?: string
}

export interface KodCommit {
  id: string
  projectId: string
  branch: string
  message: string
  files: Record<string, { name: string; content: string }>
  createdAt: number
}

export interface KodBranch {
  id: string
  projectId: string
  name: string
  createdAt: number
}

export interface UiState {
  id: 'ui'
  projectId: string | null
  openTabs: string[]
  activeTab: string | null
  pinned: string[]
  closedTabs: string[]
  expanded: string[]
  fontSize: number
  tabSize: number
  wrap: boolean
  hlTheme: string
  cleanTrailing: boolean
  bookmarks: Record<string, number[]>
  focus: boolean
  showMinimap: boolean
  showPlan: boolean
  showPreview: boolean
  split: 'none' | 'v' | 'h'
  splitTab: string | null
  typewriter: boolean
  sticky: boolean
  updatedAt: number
}

export const DEFAULT_UI = (): UiState => ({
  id: 'ui',
  projectId: null,
  openTabs: [],
  activeTab: null,
  pinned: [],
  closedTabs: [],
  expanded: [],
  fontSize: 13,
  tabSize: 2,
  wrap: false,
  hlTheme: 'default',
  cleanTrailing: false,
  bookmarks: {},
  focus: false,
  showMinimap: true,
  showPlan: false,
  showPreview: false,
  split: 'none',
  splitTab: null,
  typewriter: false,
  sticky: true,
  updatedAt: 0
})

export async function attachNodesToDefaultProject(tx: Transaction): Promise<void> {
  const projects = tx.table<KodProject, string>('projects')
  const nodes = tx.table<KodNode, string>('nodes')
  const existing = await projects.toArray()
  let pid: string
  if (existing.length > 0) {
    pid = existing[0].id
  } else {
    pid = uid()
    await projects.add({ id: pid, name: 'Mon projet', createdAt: Date.now() })
  }
  await nodes.toCollection().modify((n: KodNode) => {
    if (!n.projectId) n.projectId = pid
  })
}

export const db = createAppDb('skouar-kod', [
  { version: 1, stores: { nodes: 'id', ui: 'id', kv: 'id', versions: 'id' } },
  { version: 2, stores: { projects: 'id' }, upgrade: (tx) => attachNodesToDefaultProject(tx) },
  { version: 3, stores: { commits: 'id', branches: 'id' } },
  { version: 4, stores: { commits: 'id, projectId', branches: 'id, projectId' } },
  { version: 5, stores: { nodes: 'id, projectId, parentId' } }
])

export const kv = kvOf(db)

export async function listProjects(): Promise<KodProject[]> {
  return (await db.table<KodProject, string>('projects').toArray()).sort((a, b) => a.createdAt - b.createdAt)
}

export async function saveProject(p: KodProject): Promise<void> {
  await db.table<KodProject, string>('projects').put(p)
}

export async function getProject(id: string): Promise<KodProject | undefined> {
  return db.table<KodProject, string>('projects').get(id)
}

export async function ensureDefaultProject(): Promise<KodProject> {
  const all = await listProjects()
  if (all.length > 0) return all[0]
  const p: KodProject = { id: uid(), name: 'Mon projet', createdAt: Date.now() }
  await saveProject(p)
  return p
}

export async function listNodes(projectId: string, includeDeleted = false): Promise<KodNode[]> {
  const all = await db.table<KodNode, string>('nodes').where('projectId').equals(projectId).toArray()
  return all
    .filter((n) => n.projectId === projectId && (includeDeleted || !n.deleted))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'fr') : a.kind === 'dir' ? -1 : 1))
}

export async function getNode(id: string): Promise<KodNode | undefined> {
  return db.table<KodNode, string>('nodes').get(id)
}

export async function saveNode(n: KodNode): Promise<void> {
  n.updatedAt = Date.now()
  await db.table<KodNode, string>('nodes').put(n)
}

export async function getUi(): Promise<UiState> {
  const stored = await db.table<UiState, string>('ui').get('ui')
  return stored ? { ...DEFAULT_UI(), ...stored, id: 'ui' } : DEFAULT_UI()
}

export async function saveUi(u: UiState): Promise<void> {
  await db.table<UiState, string>('ui').put({ ...u, id: 'ui', updatedAt: Date.now() })
}

export function dbName(): string {
  return db.name
}

export async function deleteProjectCascade(projectId: string): Promise<void> {
  const allNodes = await db.table<KodNode, string>('nodes').where('projectId').equals(projectId).toArray()
  const nodeIds = new Set(allNodes.map((n) => n.id))
  if (nodeIds.size) {
    await db.table<KodNode, string>('nodes').bulkDelete([...nodeIds])
    const versions = await db.table<KodVersion, string>('versions').toArray()
    await db.table<KodVersion, string>('versions').bulkDelete(versions.filter((v) => nodeIds.has(v.nodeId)).map((v) => v.id))
  }
  await db.table<KodCommit, string>('commits').where('projectId').equals(projectId).delete()
  await db.table<KodBranch, string>('branches').where('projectId').equals(projectId).delete()
  await db.table<KodProject, string>('projects').delete(projectId)
}

export async function listVersions(nodeId: string): Promise<KodVersion[]> {
  return (await db.table<KodVersion, string>('versions').toArray())
    .filter((v) => v.nodeId === nodeId)
    .sort((a, b) => b.createdAt - a.createdAt)
}

export async function pushVersion(nodeId: string, content: string, label?: string): Promise<void> {
  const last = (await listVersions(nodeId))[0]?.createdAt ?? 0
  const createdAt = Math.max(Date.now(), last + 1)
  await db.table<KodVersion, string>('versions').put({ id: uid(), nodeId, content, createdAt, label })
  const all = await listVersions(nodeId)
  if (all.length > 50) {
    const keep = new Set(all.slice(0, 50).map((v) => v.id))
    await db.table<KodVersion, string>('versions').bulkDelete(all.filter((v) => !keep.has(v.id)).map((v) => v.id))
  }
}

export async function listCommits(projectId: string, branch?: string): Promise<KodCommit[]> {
  return (await db.table<KodCommit, string>('commits').toArray())
    .filter((c) => c.projectId === projectId && (!branch || c.branch === branch))
    .sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveCommit(c: KodCommit): Promise<void> {
  await db.table<KodCommit, string>('commits').put(c)
}

export async function listBranches(projectId: string): Promise<KodBranch[]> {
  return (await db.table<KodBranch, string>('branches').toArray())
    .filter((b) => b.projectId === projectId)
    .sort((a, b) => a.createdAt - b.createdAt)
}

export async function saveBranch(b: KodBranch): Promise<void> {
  await db.table<KodBranch, string>('branches').put(b)
}

export async function deleteBranch(id: string): Promise<void> {
  await db.table<KodBranch, string>('branches').delete(id)
}

export async function getBranch(projectId: string): Promise<string> {
  return (await kv.loadKV(`branch:${projectId}`)) ?? 'main'
}

export async function setBranch(projectId: string, name: string): Promise<void> {
  await kv.saveKV(`branch:${projectId}`, name)
  const bs = await listBranches(projectId)
  if (!bs.some((b) => b.name === name)) {
    await saveBranch({ id: uid(), projectId, name, createdAt: Date.now() })
  }
}
