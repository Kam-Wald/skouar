import { uid } from '../../shared/db'
import { db } from './store'

export interface MediaRow { id: string; bytes: Uint8Array; type: string; preview?: Uint8Array }

const media = db.table<MediaRow, string>('media')

async function raster(image: ImageBitmap, file: File, max: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(image.width, image.height))
  if (scale === 1) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas indisponible')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image non convertie')), file.type, 0.82)
  })
}

async function makeMedia(file: File): Promise<MediaRow> {
  const id = uid()
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return { id, bytes: new Uint8Array(await file.arrayBuffer()), type: file.type }
  }
  const image = await createImageBitmap(file)
  try {
    const blob = await raster(image, file, 1400)
    const preview = Math.max(image.width, image.height) > 400 ? await raster(image, file, 400) : null
    return {
      id,
      bytes: new Uint8Array(await blob.arrayBuffer()),
      type: blob.type,
      ...(preview ? { preview: new Uint8Array(await preview.arrayBuffer()) } : {})
    }
  } finally { image.close() }
}

export async function storeMedia(files: File[]): Promise<string[]> {
  const rows = await Promise.all(files.map(makeMedia))
  await db.transaction('rw', media, () => media.bulkAdd(rows))
  return rows.map(({ id }) => `local:${id}`)
}

export async function loadMedia(reference: string, preview = false): Promise<Blob | undefined> {
  const row = await media.get(reference.slice('local:'.length))
  if (!row) return undefined
  return new Blob([(preview && row.preview ? row.preview : row.bytes) as BlobPart], { type: row.type })
}
