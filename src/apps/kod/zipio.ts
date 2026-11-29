import { zipFiles, unzipFiles, entryText } from '../../shared/zip'
import { safeFileName } from './lib'
import { pathOf } from './tree'
import { dedupeName } from './importFiles'
import type { KodNode } from './store'

export interface ZipPlanFile {
  path: string
  content: string
}

export interface ZipImportPlan {
  projectName: string
  files: ZipPlanFile[]
}

export function buildZipEntries(projectName: string, nodes: KodNode[]): { name: string; data: string }[] {
  const live = nodes.filter((n) => !n.deleted)
  return live
    .filter((n) => n.kind === 'file')
    .map((n) => ({ name: `${safeFileName(projectName)}/${pathOf(live, n.id).replace(/^\//, '')}`, data: n.content }))
}

export async function exportProjectZip(projectName: string, nodes: KodNode[]): Promise<Blob> {
  return zipFiles(buildZipEntries(projectName, nodes))
}

const cleanSeg = (seg: string): string => safeFileName(seg)

export function planZipImport(entries: { name: string; text: string }[], existingProjectNames: string[]): ZipImportPlan {
  const takenProjects = new Set(existingProjectNames.map((n) => n.toLowerCase()))
  const baseName = cleanSeg(entries[0]?.name.split('/')[0] ?? 'projet-importe')
  const projectName = dedupeName(takenProjects, baseName)
  const takenPaths = new Set<string>()
  const files: ZipPlanFile[] = []
  for (const e of entries) {
    const segs = e.name.split('/').slice(1).filter((s) => s && s !== '.' && s !== '..').map(cleanSeg)
    if (!segs.length) continue
    let path = segs.join('/')
    if (takenPaths.has(path.toLowerCase())) {
      const taken = new Set([...takenPaths].map((p) => (p.split('/').pop() ?? '').toLowerCase()))
      const dir = segs.slice(0, -1).join('/')
      const newBase = dedupeName(taken, segs[segs.length - 1])
      path = dir ? `${dir}/${newBase}` : newBase
    }
    takenPaths.add(path.toLowerCase())
    files.push({ path, content: e.text })
  }
  return { projectName, files }
}

export async function importZipPlan(blob: Blob, existingProjectNames: string[]): Promise<ZipImportPlan> {
  const entries = await unzipFiles(blob)
  return planZipImport(
    entries.filter((e) => !e.name.endsWith('/')).map((e) => ({ name: e.name, text: entryText(e) })),
    existingProjectNames
  )
}

export function filesToNodes(plan: ZipImportPlan, projectId: string, uid: () => string, now: number): { dirs: Map<string, string>; nodes: KodNode[] } {
  const dirs = new Map<string, string>()
  const nodes: KodNode[] = []
  const ensureDir = (path: string): string => {
    if (!path) return ''
    if (dirs.has(path)) return dirs.get(path)!
    const parent = path.split('/').slice(0, -1).join('/')
    const parentId = parent ? ensureDir(parent) : null
    const id = uid()
    dirs.set(path, id)
    nodes.push({ id, parentId, projectId, name: path.split('/').pop() ?? path, kind: 'dir', content: '', updatedAt: now })
    return id
  }
  for (const f of plan.files) {
    const dirPath = f.path.split('/').slice(0, -1).join('/')
    const parentId = dirPath ? ensureDir(dirPath) : null
    nodes.push({ id: uid(), parentId, projectId, name: f.path.split('/').pop() ?? f.path, kind: 'file', content: f.content, updatedAt: now })
  }
  return { dirs, nodes }
}
