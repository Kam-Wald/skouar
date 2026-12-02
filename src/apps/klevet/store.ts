import { createAppDb, kvOf } from '../../shared/db'
import type { Marker, ProjectMeta, SaveState } from './model'

export const db = createAppDb('skouar-klevet', [
  {
    version: 1,
    stores: {
      kv: 'id',
      projects: 'id, updatedAt',
      sources: 'id, projectId',
      markers: 'id, projectId'
    }
  }
])

export const kv = kvOf(db)

export interface ProjectRow extends ProjectMeta {
  saveState?: SaveState
}

export interface SourceRow {
  id: string
  projectId: string
  name: string
  mime: string
  size: number
  blob: Blob
}

export interface MarkerRow extends Marker {
  projectId: string
}

export async function listProjects(): Promise<ProjectRow[]> {
  const all = await db.table<ProjectRow, string>('projects').toArray()
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveProject(p: ProjectRow): Promise<void> {
  await db.table<ProjectRow, string>('projects').put(p)
}

export async function getProject(id: string): Promise<ProjectRow | undefined> {
  return db.table<ProjectRow, string>('projects').get(id)
}

export async function deleteProject(id: string): Promise<void> {
  await db.table<ProjectRow, string>('projects').delete(id)
  const srcs = await db.table<SourceRow, string>('sources').where('projectId').equals(id).toArray()
  if (srcs.length) await db.table<SourceRow, string>('sources').bulkDelete(srcs.map((s) => s.id))
  const marks = await db.table<MarkerRow, string>('markers').where('projectId').equals(id).toArray()
  if (marks.length) await db.table<MarkerRow, string>('markers').bulkDelete(marks.map((m) => m.id))
}

export async function saveSource(projectId: string, s: Omit<SourceRow, 'projectId'>): Promise<void> {
  await db.table<SourceRow, string>('sources').put({ ...s, projectId })
}

export async function getSource(id: string): Promise<SourceRow | undefined> {
  return db.table<SourceRow, string>('sources').get(id)
}

export async function listSourcesOf(projectId: string): Promise<SourceRow[]> {
  return db.table<SourceRow, string>('sources').where('projectId').equals(projectId).toArray()
}

export function sourceAsFile(s: SourceRow): File {
  return new File([s.blob], s.name, { type: s.mime })
}

export async function listMarkersOf(projectId: string): Promise<Marker[]> {
  const rows = await db.table<MarkerRow, string>('markers').where('projectId').equals(projectId).toArray()
  return rows
    .map(({ projectId: _p, ...rest }) => rest)
    .sort((a, b) => a.t - b.t)
}

export async function saveMarker(projectId: string, m: Marker): Promise<void> {
  await db.table<MarkerRow, string>('markers').put({ ...m, projectId })
}

export async function saveMarkers(projectId: string, ms: Marker[]): Promise<void> {
  await db.table<MarkerRow, string>('markers').bulkPut(ms.map((m) => ({ ...m, projectId })))
}

export async function deleteMarker(id: string): Promise<void> {
  await db.table<MarkerRow, string>('markers').delete(id)
}

export async function replaceMarkers(projectId: string, ms: Marker[]): Promise<void> {
  await db.transaction('rw', db.table('markers'), db.table('projects'), async () => {
    const old = await db.table<MarkerRow, string>('markers').where('projectId').equals(projectId).toArray()
    if (old.length) await db.table<MarkerRow, string>('markers').bulkDelete(old.map((m) => m.id))
    if (ms.length) await db.table<MarkerRow, string>('markers').bulkPut(ms.map((m) => ({ ...m, projectId })))
  })
}
