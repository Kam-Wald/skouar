import { createAppDb, kvOf, uid } from '../../shared/db'
import { unzipFiles, zipFiles, type ZipEntry } from '../../shared/zip'
import { DEFAULT_EDIT, type EditState } from './logic'

export { uid }

export interface SkImage {
  id: string
  name: string
  type: string
  size: number
  w: number
  h: number
  blob: Blob
  orig: Blob
  createdAt: number
  updatedAt: number
  edited?: boolean
}

export interface SkVersion {
  id: string
  imageId: string
  at: number
  label: string
  state: EditState
}

export const MAX_IMPORT_BYTES = 30 * 1024 * 1024

export const db = createAppDb('skouar-skeud', [
  { version: 1, stores: { images: 'id, createdAt, name' } },
  { version: 2, stores: { kv: 'id', versions: 'id, imageId, at' } }
])

export const kv = kvOf(db)

interface SkImageRow extends Omit<SkImage, 'blob' | 'orig'> {
  blob: Uint8Array
  orig: Uint8Array
}

export const imagesT = db.table<SkImageRow, string>('images')
export const versionsT = db.table<SkVersion, string>('versions')

const toRow = async (img: SkImage): Promise<SkImageRow> => ({ ...img, blob: await blobToU8(img.blob), orig: await blobToU8(img.orig) })
const fromRow = (r: SkImageRow): SkImage => ({
  ...r,
  blob: new Blob([r.blob as unknown as BlobPart], { type: r.type }),
  orig: new Blob([r.orig as unknown as BlobPart], { type: r.type })
})

export const listImages = async (): Promise<SkImage[]> => (await imagesT.toArray()).map(fromRow)
export const putImage = async (img: SkImage): Promise<string> => {
  await imagesT.put(await toRow(img))
  return img.id
}
export const getImage = async (id: string): Promise<SkImage | undefined> => {
  const r = await imagesT.get(id)
  return r ? fromRow(r) : undefined
}
export const delImage = (id: string): Promise<void> => imagesT.delete(id)

export async function clearAll(): Promise<void> {
  await imagesT.clear()
  await versionsT.clear()
  await db.table('kv').clear()
}

export async function probeDims(file: Blob): Promise<{ w: number; h: number }> {
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(file)
      const r = { w: bmp.width, h: bmp.height }
      ;(bmp as ImageBitmap).close?.()
      return r
    }
  } catch {
    /* repli Image */
  }
  return new Promise((res) => {
    try {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        URL.revokeObjectURL(url)
        res({ w: img.naturalWidth, h: img.naturalHeight })
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        res({ w: 0, h: 0 })
      }
      img.src = url
    } catch {
      res({ w: 0, h: 0 })
    }
  })
}

export async function loadEdit(imageId: string): Promise<EditState> {
  const v = await kv.loadKV<EditState>(`edit:${imageId}`)
  return v ?? { ...DEFAULT_EDIT, filter: { ...DEFAULT_EDIT.filter }, frame: { ...DEFAULT_EDIT.frame }, layers: [] }
}

export async function saveEdit(imageId: string, st: EditState): Promise<void> {
  await kv.saveKV(`edit:${imageId}`, st)
}

export async function addVersion(imageId: string, state: EditState, label: string, max = 10): Promise<SkVersion> {
  const v: SkVersion = { id: uid(), imageId, at: Date.now(), label, state }
  await versionsT.put(v)
  const all = (await versionsT.where('imageId').equals(imageId).toArray()).sort((a, b) => b.at - a.at)
  for (const old of all.slice(max)) await versionsT.delete(old.id)
  return v
}

export async function listVersions(imageId: string): Promise<SkVersion[]> {
  const all = await versionsT.where('imageId').equals(imageId).toArray()
  return all.sort((a, b) => b.at - a.at)
}

export async function restoreVersion(imageId: string, v: SkVersion): Promise<void> {
  const current = await loadEdit(imageId)
  await kv.saveKV(`preRestore:${imageId}`, current)
  await kv.saveKV(`edit:${imageId}`, v.state)
}

export async function undoRestore(imageId: string): Promise<void> {
  const pre = await kv.loadKV<EditState>(`preRestore:${imageId}`)
  if (pre) await kv.saveKV(`edit:${imageId}`, pre)
}

export const extOf = (type: string): string => (type === 'image/png' ? 'png' : type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'bin')

export async function blobToU8(b: Blob): Promise<Uint8Array> {
  if (typeof b.arrayBuffer === 'function') return new Uint8Array(await b.arrayBuffer())
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(new Uint8Array(r.result as ArrayBuffer))
    r.onerror = () => rej(r.error)
    r.readAsArrayBuffer(b)
  })
}

export interface SkManifestImage {
  id: string
  name: string
  type: string
  size: number
  w: number
  h: number
  createdAt: number
  updatedAt: number
  edited?: boolean
  edit?: EditState
}

export interface SkManifest {
  app: 'skouar-skeud'
  version: 1
  at: number
  images: SkManifestImage[]
}

export async function exportAll(): Promise<Blob> {
  const images = await listImages()
  const manifest: SkManifest = { app: 'skouar-skeud', version: 1, at: Date.now(), images: [] }
  const entries: { name: string; data: string | Uint8Array }[] = []
  for (const img of images) {
    const ext = extOf(img.type)
    const edit = await kv.loadKV<EditState>(`edit:${img.id}`)
    manifest.images.push({
      id: img.id,
      name: img.name,
      type: img.type,
      size: img.size,
      w: img.w,
      h: img.h,
      createdAt: img.createdAt,
      updatedAt: img.updatedAt,
      edited: img.edited,
      edit: edit && JSON.stringify(edit) !== JSON.stringify(DEFAULT_EDIT) ? edit : undefined
    })
    entries.push({ name: `images/${img.id}.${ext}`, data: await blobToU8(img.blob) })
    entries.push({ name: `orig/${img.id}.${ext}`, data: await blobToU8(img.orig) })
  }
  entries.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) })
  return zipFiles(entries)
}

export interface SkParsed {
  manifest: SkManifest
  files: Map<string, Uint8Array>
}

export function parseSkExport(entries: ZipEntry[]): SkParsed {
  const manEntry = entries.find((e) => e.name === 'manifest.json')
  if (!manEntry) throw new Error('ZIP invalide : manifest.json manquant')
  let man: unknown
  try {
    man = JSON.parse(new TextDecoder().decode(manEntry.data))
  } catch {
    throw new Error('ZIP invalide : manifest illisible')
  }
  const m = man as Partial<SkManifest>
  if (!m || m.app !== 'skouar-skeud') throw new Error("ZIP invalide : ce n'est pas une bibliothèque Skeud")
  if (!Array.isArray(m.images)) throw new Error('ZIP invalide : liste d’images manquante')
  for (const im of m.images) {
    if (!im || typeof im.id !== 'string' || typeof im.name !== 'string') throw new Error('ZIP invalide : image sans id/nom')
  }
  const files = new Map<string, Uint8Array>()
  for (const e of entries) {
    if (e.name === 'manifest.json') continue
    if (!e.name.startsWith('images/') && !e.name.startsWith('orig/')) throw new Error(`ZIP invalide : entrée inattendue « ${e.name} »`)
    files.set(e.name, e.data)
  }
  for (const im of m.images) {
    const ext = extOf(im.type ?? '')
    if (!files.has(`images/${im.id}.${ext}`) || !files.has(`orig/${im.id}.${ext}`)) {
      throw new Error(`ZIP invalide : fichiers manquants pour « ${im.name} »`)
    }
  }
  return { manifest: { app: 'skouar-skeud', version: 1, at: typeof m.at === 'number' ? m.at : Date.now(), images: m.images as SkManifestImage[] }, files }
}

export async function importAll(parsed: SkParsed): Promise<void> {
  await imagesT.clear()
  await versionsT.clear()
  const kvT = db.table('kv')
  const keys = await kvT.toArray()
  for (const k of keys) {
    if (String(k.id ?? k.key ?? '').startsWith('edit:') || String(k.id ?? k.key ?? '').startsWith('preRestore:')) await kvT.delete(k.id ?? k.key)
  }
  for (const im of parsed.manifest.images) {
    const ext = extOf(im.type ?? '')
    const blob = new Blob([parsed.files.get(`images/${im.id}.${ext}`) as unknown as BlobPart], { type: im.type })
    await imagesT.put({
      id: im.id,
      name: im.name,
      type: im.type ?? 'image/png',
      size: im.size ?? blob.size,
      w: im.w ?? 0,
      h: im.h ?? 0,
      blob: parsed.files.get(`images/${im.id}.${ext}`)!,
      orig: parsed.files.get(`orig/${im.id}.${ext}`)!,
      createdAt: im.createdAt ?? Date.now(),
      updatedAt: im.updatedAt ?? Date.now(),
      edited: im.edited
    })
    if (im.edit) await kv.saveKV(`edit:${im.id}`, im.edit)
  }
}

export async function importZipBlob(b: Blob): Promise<void> {
  const entries = await unzipFiles(b)
  const parsed = parseSkExport(entries)
  await importAll(parsed)
}
