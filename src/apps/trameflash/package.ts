// Paquet portable de projet Trameflash : .trameflash.zip (médias inclus), validé à l'import.
import { blobToU8, unzipFiles, zipFiles } from '../../shared/zip'
import { uid } from '../../shared/db'
import { validateProject, type MediaMeta, type Project } from './model'
import type { MediaRow } from './store'

export const PACKAGE_FORMAT = 'skouar-trameflash'
export const PACKAGE_VERSION = 1
export const PACKAGE_MAX_BYTES = 2 * 1024 * 1024 * 1024 // 2 Go : borne de sécurité avant lecture

interface PackageFile {
  project: Project
  media: { meta: Omit<MediaMeta, 'id'> & { id: string; file: string }; blob: Blob }[]
}

/** Construit le .zip : project.json + media/<fichier>. */
export async function exportProjectPackage(project: Project, media: MediaRow[]): Promise<Blob> {
  const usedIds = new Set([...project.clips.map((c) => c.mediaId), ...project.audio.map((a) => a.mediaId)])
  const used = media.filter((m) => usedIds.has(m.id))
  const files: { name: string; data: string | Uint8Array }[] = [
    {
      name: 'project.json',
      data: JSON.stringify({ format: PACKAGE_FORMAT, version: PACKAGE_VERSION, at: Date.now(), project }, null, 2)
    }
  ]
  const mediaIndex: { id: string; name: string; file: string; kind: string; mime: string; size: number; duration: number | null; width: number | null; height: number | null }[] = []
  for (const m of used) {
    const file = `media/${m.id}_${m.name.replace(/[^\w.-]+/g, '_')}`
    files.push({ name: file, data: await blobToU8(m.blob) })
    mediaIndex.push({ id: m.id, name: m.name, file, kind: m.kind, mime: m.mime, size: m.size, duration: m.duration, width: m.width, height: m.height })
  }
  files.push({ name: 'media/index.json', data: JSON.stringify(mediaIndex, null, 2) })
  return zipFiles(files)
}

export const estimatePackageBytes = (media: MediaRow[], project: Project): number => {
  const usedIds = new Set([...project.clips.map((c) => c.mediaId), ...project.audio.map((a) => a.mediaId)])
  return usedIds.size * 2048 + media.filter((m) => usedIds.has(m.id)).reduce((a, m) => a + m.size, 0) + 4096
}

/** Lit et valide un .trameflash.zip. */
export async function parseProjectPackage(blob: Blob): Promise<PackageFile> {
  if (blob.size > PACKAGE_MAX_BYTES) throw new Error(`Archive trop lourde (${(blob.size / 1048576).toFixed(0)} Mo > 2 Go)`)
  const entries = await unzipFiles(blob)
  const byName = new Map(entries.map((e) => [e.name, e]))
  const pj = byName.get('project.json')
  if (!pj) throw new Error('project.json manquant dans l’archive')
  let parsed: unknown
  try { parsed = JSON.parse(new TextDecoder().decode(pj.data)) } catch { throw new Error('project.json illisible') }
  const rec = parsed as { format?: string; version?: number; project?: unknown }
  if (rec.format !== PACKAGE_FORMAT) throw new Error('Ce n’est pas une sauvegarde Trameflash')
  if (typeof rec.version !== 'number' || rec.version > PACKAGE_VERSION) throw new Error('Version de sauvegarde trop récente')
  const project = validateProject(rec.project)
  const idxEntry = byName.get('media/index.json')
  const index: { id: string; name: string; file: string; kind: string; mime: string; size: number; duration: number | null; width: number | null; height: number | null }[] =
    idxEntry ? JSON.parse(new TextDecoder().decode(idxEntry.data)) : []
  const media: PackageFile['media'] = []
  for (const item of index) {
    const entry = byName.get(item.file)
    if (!entry) throw new Error(`Média manquant dans l’archive : ${item.name}`)
    if (typeof item.id !== 'string' || !/^[\w-]+$/.test(item.id)) throw new Error('Média invalide (id)')
    media.push({
      meta: { id: item.id, name: String(item.name ?? 'média'), kind: item.kind === 'video' || item.kind === 'audio' ? item.kind : 'image', mime: String(item.mime ?? ''), size: Number(item.size ?? entry.data.length), duration: item.duration ?? null, width: item.width ?? null, height: item.height ?? null, file: item.file },
      blob: new Blob([entry.data.slice().buffer as ArrayBuffer])
    })
  }
  // les clips/audio doivent tous retrouver leur média
  const ids = new Set(media.map((m) => m.meta.id))
  for (const c of [...project.clips, ...project.audio]) {
    if (!ids.has(c.mediaId)) throw new Error(`Média référencé mais absent de l’archive : ${c.mediaId}`)
  }
  return { project, media }
}

/** Réimporte un paquet : nouveaux ids pour éviter tout écrasement, médias persistés. */
export async function importProjectPackage(blob: Blob): Promise<{ project: Project; media: MediaRow[] }> {
  const { project, media } = await parseProjectPackage(blob)
  const idMap = new Map<string, string>()
  for (const m of media) idMap.set(m.meta.id, uid())
  const remap = (id: string) => idMap.get(id) ?? id
  const newProject: Project = {
    ...project,
    id: uid(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    clips: project.clips.map((c) => ({ ...c, id: uid(), mediaId: remap(c.mediaId) })),
    audio: project.audio.map((a) => ({ ...a, id: uid(), mediaId: remap(a.mediaId) })),
    titles: project.titles.map((t) => ({ ...t, id: uid() }))
  }
  const rows: MediaRow[] = media.map((m) => ({
    ...m.meta,
    id: remap(m.meta.id),
    projectId: newProject.id,
    blob: m.blob
  }))
  return { project: newProject, media: rows }
}
