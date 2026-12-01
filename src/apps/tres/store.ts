import { createAppDb, kvOf } from '../../shared/db'
import type { Board, Drawing, MediaRef, Piste, ProjectMeta } from './model'

export const db = createAppDb('skouar-tres', [
  {
    version: 1,
    stores: {
      kv: 'id',
      projects: 'id, updatedAt',
      drawings: 'id, projectId',
      media: 'id, projectId'
    }
  },
  {
    version: 2,
    stores: {
      boards: 'id, projectId',
      pistes: 'id, projectId'
    }
  }
])

export const kv = kvOf(db)

export interface ProjectRow extends ProjectMeta {
  projectId?: string
}

export interface DrawingRow extends Drawing {
  projectId: string
}

export interface MediaRow {
  id: string
  projectId: string
  name: string
  mime: string
  size: number
  blob: Blob
}

export type { Drawing, MediaRef, ProjectMeta }

export interface TresSettings {
  lastProjectId: string | null
  grid: boolean
  snap: boolean
}

export const DEFAULT_SETTINGS: TresSettings = { lastProjectId: null, grid: false, snap: true }

export async function listProjects(): Promise<ProjectRow[]> {
  const all = await db.table<ProjectRow, string>('projects').toArray()
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveProject(p: ProjectRow): Promise<void> {
  await db.table<ProjectRow, string>('projects').put({ ...p, projectId: p.id })
}

export async function deleteProject(id: string): Promise<void> {
  await db.table<ProjectRow, string>('projects').delete(id)
  const drawings = await db.table<DrawingRow, string>('drawings').where('projectId').equals(id).toArray()
  if (drawings.length) await db.table<DrawingRow, string>('drawings').bulkDelete(drawings.map((d) => d.id))
  const media = await db.table<MediaRow, string>('media').where('projectId').equals(id).toArray()
  if (media.length) await db.table<MediaRow, string>('media').bulkDelete(media.map((m) => m.id))
}

export async function saveDrawing(projectId: string, d: Drawing): Promise<void> {
  await db.table<DrawingRow, string>('drawings').put({ ...d, projectId })
}

export async function loadDrawing(id: string): Promise<Drawing | undefined> {
  const r = await db.table<DrawingRow, string>('drawings').get(id)
  if (!r) return undefined
  const { projectId: _p, ...rest } = r
  return rest
}

export async function listDrawingsOf(projectId: string): Promise<Drawing[]> {
  const rows = await db.table<DrawingRow, string>('drawings').where('projectId').equals(projectId).toArray()
  return rows.map(({ projectId: _p, ...rest }) => rest)
}

export async function saveMedia(projectId: string, m: MediaRef): Promise<void> {
  await db.table<MediaRow, string>('media').put({ id: m.id, projectId, name: m.name, mime: m.mime, size: m.size, blob: m.blob })
}

export async function getMedia(id: string): Promise<MediaRow | undefined> {
  return db.table<MediaRow, string>('media').get(id)
}

export async function listMediaOf(projectId: string): Promise<MediaRow[]> {
  return db.table<MediaRow, string>('media').where('projectId').equals(projectId).toArray()
}

export interface BoardRow extends Board {
  projectId: string
}

export interface PisteRow extends Piste {
  projectId: string
}

export async function saveBoard(projectId: string, b: Board): Promise<void> {
  await db.table<BoardRow, string>('boards').put({ ...b, projectId })
}

export async function loadBoard(id: string): Promise<Board | undefined> {
  const r = await db.table<BoardRow, string>('boards').get(id)
  if (!r) return undefined
  const { projectId: _p, ...rest } = r
  return rest
}

export async function savePiste(projectId: string, p: Piste): Promise<void> {
  await db.table<PisteRow, string>('pistes').put({ ...p, projectId })
}

export async function listPistesOf(projectId: string): Promise<Piste[]> {
  const rows = await db.table<PisteRow, string>('pistes').where('projectId').equals(projectId).toArray()
  return rows.map(({ projectId: _p, ...rest }) => rest)
}

export { type Board }
