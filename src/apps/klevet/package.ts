import { zipFiles, unzipFiles, entryText, blobToU8 } from '../../shared/zip'
import { uid } from '../../shared/db'
import type { Marker } from './model'
import type { EditSegment } from './edit'
import type { ProjectRow, SourceRow } from './store'
import { saveMarkers, saveProject, saveSource } from './store'

export const PACKAGE_FORMAT = 'klevet-project'
export const PACKAGE_VERSION = 1

export const MAX_PACKAGE_ENTRIES = 60
export const MAX_PACKAGE_BYTES = 600 * 1024 * 1024

export class PackageError extends Error {}

interface Manifest {
  format: string
  version: number
  project: {
    id: string
    name: string
    sourceId: string
    duration: number
    sampleRate: number
    channels: number
    segments: EditSegment[]
    createdAt: number
    updatedAt: number
  }
  markers: Marker[]
}

/** Construit le paquet .klevet.zip : manifeste JSON versionné + sources binaires. */
export async function buildProjectPackage(project: ProjectRow, markers: Marker[], sources: SourceRow[]): Promise<Blob> {
  const manifest: Manifest = {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    project: {
      id: project.id,
      name: project.name,
      sourceId: project.sourceId,
      duration: project.duration,
      sampleRate: project.sampleRate,
      channels: project.channels,
      segments: project.segments as EditSegment[],
      createdAt: project.createdAt,
      updatedAt: project.updatedAt
    },
    markers
  }
  const entries: { name: string; data: string | Uint8Array }[] = [{ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) }]
  for (const s of sources) {
    const ext = (s.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin'
    entries.push({ name: `sources/${s.id}.${ext}`, data: await blobToU8(s.blob) })
  }
  return zipFiles(entries)
}

export interface ParsedPackage {
  name: string
  sourceId: string
  segments: EditSegment[]
  markers: Marker[]
  duration: number
  sampleRate: number
  channels: number
  sources: { oldId: string; name: string; mime: string; blob: Blob }[]
}

/** Valide un paquet avant toute écriture : structure, version, limites, références résolues. */
export async function parseProjectPackage(file: File): Promise<ParsedPackage> {
  let entries
  try {
    entries = await unzipFiles(file)
  } catch {
    throw new PackageError('Archive ZIP illisible')
  }
  if (entries.length > MAX_PACKAGE_ENTRIES) throw new PackageError(`Trop d’entrées (max ${MAX_PACKAGE_ENTRIES})`)
  let total = 0
  for (const e of entries) {
    total += e.data.length
    if (total > MAX_PACKAGE_BYTES) throw new PackageError('Taille décompressée au-delà du plafond (600 Mo)')
  }
  const mEntry = entries.find((e) => e.name === 'manifest.json')
  if (!mEntry) throw new PackageError('manifest.json manquant')
  let manifest: Manifest
  try {
    manifest = JSON.parse(entryText(mEntry))
  } catch {
    throw new PackageError('Manifeste illisible')
  }
  if (manifest.format !== PACKAGE_FORMAT) throw new PackageError('Format de paquet inconnu')
  if (manifest.version !== PACKAGE_VERSION) throw new PackageError(`Version de paquet non prise en charge (${manifest.version})`)
  const p = manifest.project
  if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !Array.isArray(p.segments) || !p.segments.length) {
    throw new PackageError('Manifeste incomplet')
  }
  for (const s of p.segments) {
    if (typeof s.sourceId !== 'string' || typeof s.start !== 'number' || typeof s.duration !== 'number' || s.duration <= 0) {
      throw new PackageError('Segment invalide dans le manifeste')
    }
  }
  const sources: ParsedPackage['sources'] = []
  const ids = new Set<string>()
  for (const e of entries) {
    if (!e.name.startsWith('sources/')) continue
    const oldId = e.name.slice('sources/'.length).replace(/\.[^.]+$/, '')
    if (!oldId) throw new PackageError('Source sans identifiant')
    ids.add(oldId)
    sources.push({ oldId, name: e.name.slice('sources/'.length), mime: 'audio/wav', blob: new Blob([e.data as BlobPart], { type: 'audio/wav' }) })
  }
  for (const s of p.segments) if (!ids.has(s.sourceId)) throw new PackageError(`Source référencée absente du paquet : ${s.sourceId}`)
  if (!ids.has(p.sourceId)) throw new PackageError('Source principale absente du paquet')
  return {
    name: p.name,
    sourceId: p.sourceId,
    segments: p.segments,
    markers: Array.isArray(manifest.markers) ? manifest.markers : [],
    duration: p.duration,
    sampleRate: p.sampleRate,
    channels: p.channels,
    sources
  }
}

/** Import : crée toujours un NOUVEAU projet (ids régénérés), n’écrit rien en cas d’échec. */
export async function importProjectPackage(file: File): Promise<ProjectRow> {
  const pkg = await parseProjectPackage(file)
  const now = Date.now()
  const pid = uid()
  const idMap = new Map<string, string>()
  for (const s of pkg.sources) idMap.set(s.oldId, uid())
  const project: ProjectRow = {
    id: pid,
    name: `${pkg.name} (import)`,
    sourceId: idMap.get(pkg.sourceId)!,
    duration: pkg.duration,
    sampleRate: pkg.sampleRate,
    channels: pkg.channels,
    segments: pkg.segments.map((s) => ({ ...s, id: uid(), sourceId: idMap.get(s.sourceId)! })),
    createdAt: now,
    updatedAt: now
  }
  for (const s of pkg.sources) {
    await saveSource(pid, { id: idMap.get(s.oldId)!, name: s.name, mime: s.mime, size: s.blob.size, blob: s.blob })
  }
  await saveProject(project)
  await saveMarkers(
    pid,
    pkg.markers.map((m) => ({ ...m, id: uid() }))
  )
  return project
}
