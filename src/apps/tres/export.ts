import type { Board, Drawing, Piste } from './model'
import { visibleObjects } from './model'
import { strokeWidthAt } from './engine'
import { blobToU8, zipFiles, unzipFiles, entryText } from '../../shared/zip'
import { uid } from '../../shared/db'

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** SVG d'un cadre/croquis : géométries vectorielles conservées ; traits à pression en segments (contours équivalents) */
export function drawingToSvg(d: Drawing, excludeStudy = true): string {
  const parts: string[] = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}" height="${d.h}" viewBox="0 0 ${d.w} ${d.h}">`)
  if (d.bg && d.bg !== 'transparent') parts.push(`<rect width="${d.w}" height="${d.h}" fill="${esc(d.bg)}"/>`)
  for (const layer of d.layers) {
    if (!layer.visible) continue
    if (layer.study && excludeStudy) continue
    const objs = visibleObjects(d).filter((o) => o.layerId === layer.id)
    if (!objs.length && !layer.study) continue
    parts.push(`<g opacity="${layer.opacity}">`)
    for (const o of objs) {
      if (o.kind === 'stroke') {
        const pts = o.points
        if (pts.length === 1) {
          parts.push(`<circle cx="${pts[0].x}" cy="${pts[0].y}" r="${strokeWidthAt(o, 0) / 2}" fill="${o.color}" fill-opacity="${o.opacity}"/>`)
        } else {
          for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1]
            const b = pts[i]
            const w = (strokeWidthAt(o, i - 1) + strokeWidthAt(o, i)) / 2
            parts.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${o.color}" stroke-width="${w}" stroke-linecap="round" stroke-opacity="${o.opacity}"/>`)
          }
        }
      } else if (o.kind === 'shape') {
        const rot = ` transform="rotate(${(o.rotation * 180) / Math.PI} ${o.x + o.w / 2} ${o.y + o.h / 2})"`
        const fill = o.fill ? ` fill="${esc(o.fill)}"` : ' fill="none"'
        const stroke = o.stroke ? ` stroke="${esc(o.stroke)}" stroke-width="${o.strokeWidth}"` : ''
        if (o.shape === 'rect') parts.push(`<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}"${fill}${stroke}${rot}/>`)
        else if (o.shape === 'ellipse') parts.push(`<ellipse cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" rx="${o.w / 2}" ry="${o.h / 2}"${fill}${stroke}${rot}/>`)
        else {
          parts.push(`<line x1="${o.x}" y1="${o.y}" x2="${o.x + o.w}" y2="${o.y + o.h}" stroke="${esc(o.stroke ?? '#000')}" stroke-width="${o.strokeWidth}" stroke-linecap="round"${rot}/>`)
          if (o.shape === 'arrow') {
            const ang = (Math.atan2(o.h, o.w) + o.rotation) * 180 / Math.PI
            parts.push(`<path d="M ${o.x + o.w} ${o.y + o.h} l ${-14} 0 m 14 0 l 0 -14" stroke="${esc(o.stroke ?? '#000')}" stroke-width="${o.strokeWidth}" fill="none" transform="rotate(${ang} ${o.x + o.w} ${o.y + o.h})"/>`)
          }
        }
      } else {
        const lines = o.text.split('\n')
        parts.push(`<text x="${o.x}" y="${o.y}" font-size="${o.fontSize}" font-family="sans-serif" fill="${esc(o.color)}" transform="rotate(${(o.rotation * 180) / Math.PI} ${o.x} ${o.y})">${lines.map((l, i) => `<tspan x="${o.x}" dy="${i ? o.fontSize * 1.25 : 0}">${esc(l)}</tspan>`).join('')}</text>`)
      }
    }
    parts.push('</g>')
  }
  parts.push('</svg>')
  return parts.join('\n')
}

export interface ProjectPackage {
  format: 'skouar-tres-projet'
  version: 1
  exportedAt: number
  project: { id: string; kind: 'sketch' | 'board'; name: string; drawingIds: string[]; createdAt: number; updatedAt: number }
  board?: Board
  drawings: Drawing[]
  pistes: Piste[]
  media: { id: string; name: string; mime: string; file: string }[]
}

export const PACKAGE_LIMITS = {
  maxZipBytes: 100 * 1024 * 1024,
  maxEntries: 200,
  maxUncompressedBytes: 300 * 1024 * 1024
}

export async function exportProjectPackage(project: ProjectPackage['project'], board: Board | undefined, drawings: Drawing[], pistes: Piste[], media: { id: string; name: string; mime: string; blob: Blob }[]): Promise<Blob> {
  const manifest: ProjectPackage = {
    format: 'skouar-tres-projet',
    version: 1,
    exportedAt: Date.now(),
    project,
    board,
    drawings,
    pistes,
    media: media.map((m) => ({ id: m.id, name: m.name, mime: m.mime, file: `media/${m.id}` }))
  }
  const entries: { name: string; data: string | Uint8Array }[] = [{ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) }]
  for (const m of media) entries.push({ name: `media/${m.id}`, data: await blobToU8(m.blob) })
  return zipFiles(entries)
}

export class PackageError extends Error {}

/** Valide un paquet avant toute écriture : limites + structure ; n'écrit rien en cas d'échec */
export async function validateProjectPackage(file: Blob): Promise<ProjectPackage & { mediaBlobs: Map<string, Blob> }> {
  if (file.size > PACKAGE_LIMITS.maxZipBytes) throw new PackageError(`Paquet trop volumineux (${Math.round(file.size / 1048576)} Mo > 100 Mo)`)
  let entries
  try {
    entries = await unzipFiles(file)
  } catch {
    throw new PackageError('Archive illisible — paquet invalide')
  }
  if (entries.length > PACKAGE_LIMITS.maxEntries) throw new PackageError(`Trop d’entrées (${entries.length} > ${PACKAGE_LIMITS.maxEntries})`)
  const manifestEntry = entries.find((e) => e.name === 'manifest.json')
  if (!manifestEntry) throw new PackageError('manifest.json manquant')
  let m: ProjectPackage
  try {
    m = JSON.parse(entryText(manifestEntry))
  } catch {
    throw new PackageError('manifest.json illisible')
  }
  if (m.format !== 'skouar-tres-projet' || m.version !== 1) throw new PackageError('Format de paquet non reconnu')
  if (!m.project || typeof m.project.name !== 'string' || !Array.isArray(m.drawings) || !Array.isArray(m.pistes) || !Array.isArray(m.media)) throw new PackageError('Manifeste incomplet')
  let total = 0
  const mediaBlobs = new Map<string, Blob>()
  for (const e of entries) {
    if (e.name === 'manifest.json') continue
    if (!e.name.startsWith('media/')) throw new PackageError(`Entrée inattendue : ${e.name}`)
    total += e.data.length
    if (total > PACKAGE_LIMITS.maxUncompressedBytes) throw new PackageError('Taille décompressée au-delà du plafond de 300 Mo')
    mediaBlobs.set(e.name.slice(6), new Blob([e.data as BlobPart]))
  }
  for (const mm of m.media) {
    if (!mediaBlobs.has(mm.id)) throw new PackageError(`Média manquant dans le paquet : ${mm.name}`)
  }
  return { ...m, mediaBlobs }
}

/** Importe un paquet validé en NOUVEAU projet (ids régénérés) ; n'écrase jamais un projet existant */
export function remapPackage(pkg: ProjectPackage & { mediaBlobs: Map<string, Blob> }): {
  projectId: string
  project: ProjectPackage['project']
  board?: Board
  drawings: Drawing[]
  pistes: Piste[]
  media: { id: string; name: string; mime: string; size: number; blob: Blob }[]
} {
  const pid = uid()
  const idMap = new Map<string, string>()
  const mapId = (old: string): string => {
    if (!idMap.has(old)) idMap.set(old, uid())
    return idMap.get(old)!
  }
  const drawings = pkg.drawings.map((d) => ({
    ...d,
    id: mapId(d.id),
    layers: d.layers.map((l) => ({ ...l, id: mapId(l.id) })),
    objects: d.objects.map((o) => ({ ...o, id: mapId(o.id), layerId: mapId(o.layerId) }))
  }))
  const board = pkg.board
    ? {
        ...pkg.board,
        id: mapId(pkg.board.id),
        items: pkg.board.items.map((it) => ({
          ...it,
          id: mapId(it.id),
          groupId: it.groupId ? mapId(it.groupId) : null,
          ...(it.kind === 'frame' ? { drawingId: mapId(it.drawingId) } : {}),
          ...(it.kind === 'image' ? { mediaId: mapId(it.mediaId) } : {})
        }))
      }
    : undefined
  const pistes = pkg.pistes.map((p) => ({
    ...p,
    id: mapId(p.id),
    drawingId: mapId(p.drawingId),
    refItemIds: p.refItemIds.map(mapId),
    mediaIds: p.mediaIds.map(mapId)
  }))
  const media = pkg.media.map((m) => {
    const blob = pkg.mediaBlobs.get(m.id)!
    return { id: mapId(m.id), name: m.name, mime: m.mime, size: blob.size, blob }
  })
  return {
    projectId: pid,
    project: { ...pkg.project, id: pid, drawingIds: pkg.project.drawingIds.map(mapId) },
    board,
    drawings,
    pistes,
    media
  }
}

export async function boardToPdfBlob(board: Board, drawings: Drawing[], renderFrame: (d: Drawing) => Promise<Blob>): Promise<Blob> {
  const { PDFDocument, rgb } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const frames = board.items.filter((it) => it.kind === 'frame')
  const pages = frames.length ? frames : [null]
  for (const fr of pages) {
    const page = doc.addPage([595, 842])
    page.drawText(board.name, { x: 40, y: 800, size: 16, color: rgb(0, 0, 0) })
    if (fr) {
      const d = drawings.find((x) => x.id === (fr as { drawingId: string }).drawingId)
      if (d) {
        const png = await renderFrame(d)
        const bytes = await png.arrayBuffer()
        const img = await doc.embedPng(bytes)
        const maxW = 515
        const scale = Math.min(maxW / d.w, 700 / d.h)
        page.drawImage(img, { x: 40, y: 800 - 40 - d.h * scale, width: d.w * scale, height: d.h * scale })
      }
    } else {
      page.drawText('Planche', { x: 40, y: 760, size: 12, color: rgb(0.4, 0.4, 0.4) })
    }
  }
  const bytes = await doc.save()
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}
