export const MAX_PHOTO_BYTES = 8 * 1024 * 1024

export const readAsDataUrl = (f: File): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result ?? ''))
    r.onerror = () => rej(r.error)
    r.readAsDataURL(f)
  })

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('image illisible'))
    img.src = src
  })

export async function fileToDataUrlResized(file: File, maxBytes = MAX_PHOTO_BYTES, maxDim = 512): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Ce fichier n’est pas une image')
  const raw = await readAsDataUrl(file)
  if (raw.length <= Math.ceil(maxBytes * 1.4)) return raw
  try {
    const img = await loadImage(raw)
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.width * scale))
    c.height = Math.max(1, Math.round(img.height * scale))
    const ctx = c.getContext('2d')
    if (!ctx) return raw
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const out = c.toDataURL('image/jpeg', 0.82)
    return out.length <= Math.ceil(maxBytes * 1.4) ? out : raw
  } catch {
    return raw
  }
}

export async function fileToDataUrlChecked(file: File, maxBytes = MAX_PHOTO_BYTES): Promise<string> {
  if (file.type.startsWith('image/')) return fileToDataUrlResized(file, maxBytes)
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    if (file.size > maxBytes) throw new Error('Fichier trop volumineux (8 Mo maximum)')
    return readAsDataUrl(file)
  }
  throw new Error('Seules les images et les PDF sont acceptés')
}
