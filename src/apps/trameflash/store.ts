import { createAppDb, kvOf, uid } from '../../shared/db'
import type { MediaMeta, Project, TitleStyle } from './model'

export { uid }
export type { MediaMeta, Project }

export const db = createAppDb('skouar-trameflash', [
  {
    version: 1,
    stores: {
      kv: 'id',
      projects: 'id, updatedAt',
      media: 'id, projectId'
    }
  }
])

export const kv = kvOf(db)

export interface MediaRow extends MediaMeta {
  projectId: string
  blob: Blob
}

export const projectsT = db.table<Project, string>('projects')
export const mediaT = db.table<MediaRow, string>('media')

export const listProjects = (): Promise<Project[]> => projectsT.orderBy('updatedAt').reverse().toArray()
export const getProject = (id: string): Promise<Project | undefined> => projectsT.get(id)
export const putProject = (p: Project): Promise<string> => projectsT.put({ ...p, updatedAt: Date.now() }).then(() => p.id)
export const delProject = async (id: string): Promise<void> => {
  // V2c : ne supprime les médias que si aucune variante du parent ne les utilise plus
  const others = await projectsT.toArray()
  const variantExists = others.some((p) => p.parentId === id)
  if (!variantExists) await mediaT.where('projectId').equals(id).delete()
  await projectsT.delete(id)
}

export const listMedia = (projectId: string): Promise<MediaRow[]> => mediaT.where('projectId').equals(projectId).toArray()
export const getMedia = (id: string): Promise<MediaRow | undefined> => mediaT.get(id)
export const putMedia = (m: MediaRow): Promise<string> => mediaT.put(m).then(() => m.id)
export const delMedia = (id: string): Promise<void> => mediaT.delete(id)

/** Médias utilisés par le montage (pour avertir avant suppression). */
export const mediaUsage = (p: Project, mediaId: string): string[] => {
  const uses: string[] = []
  if (p.clips.some((c) => c.mediaId === mediaId)) uses.push('clips vidéo')
  if (p.audio.some((a) => a.mediaId === mediaId)) uses.push('piste audio')
  return uses
}

export const listTitleStyles = async (): Promise<TitleStyle[]> => (await kv.loadKV<TitleStyle[]>('tf:titleStyles')) ?? []
export const saveTitleStyles = (list: TitleStyle[]): Promise<void> => kv.saveKV('tf:titleStyles', list)

export const clearAllTables = (): Promise<void[]> => Promise.all([projectsT.clear(), mediaT.clear(), db.table('kv').clear()])
