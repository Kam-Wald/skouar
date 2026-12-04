// Passerelle inter-applis Skouar : « Envoyer vers <app> » via localStorage (métadonnées + dataURL,
// avec garde-fou de taille et repli sur téléchargement fichier pour les gros médias).
export interface HandoffItem {
  id: string
  fromApp: string
  name: string
  kind: 'image' | 'audio' | 'video'
  mime: string
  dataUrl?: string // présent si <= HANDOFF_MAX_CHARS
  note?: string
  at: number
}

const KEY = (appId: string) => `skouar:handoff:${appId}`
export const HANDOFF_MAX_CHARS = 3_000_000 // ~2,2 Mo en dataURL

export function sendHandoff(appId: string, item: Omit<HandoffItem, 'id' | 'at'> & { id?: string }): { stored: boolean } {
  const id = item.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const entry: HandoffItem = { ...item, id, at: Date.now() }
  const list = listHandoffs(appId)
  const stored = !!entry.dataUrl && entry.dataUrl.length <= HANDOFF_MAX_CHARS
  list.push(stored ? entry : { ...entry, dataUrl: undefined })
  try {
    localStorage.setItem(KEY(appId), JSON.stringify(list.slice(-20)))
  } catch {
    // quota dépassé : on garde quand même l'entrée sans dataUrl
    localStorage.setItem(KEY(appId), JSON.stringify(list.slice(-20).map((x) => ({ ...x, dataUrl: undefined }))))
  }
  return { stored }
}

export function listHandoffs(appId: string): HandoffItem[] {
  try {
    const raw = localStorage.getItem(KEY(appId))
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.id === 'string') : []
  } catch {
    return []
  }
}

export function consumeHandoff(appId: string, id: string): HandoffItem | null {
  const list = listHandoffs(appId)
  const item = list.find((x) => x.id === id) ?? null
  localStorage.setItem(KEY(appId), JSON.stringify(list.filter((x) => x.id !== id)))
  return item
}

export const dataUrlToBlob = (dataUrl: string): Blob => {
  const [meta, data] = dataUrl.split(',')
  const mime = meta.match(/data:([^;]+)/)?.[1] ?? 'application/octet-stream'
  const bin = atob(data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(new Error('lecture blob'))
  r.readAsDataURL(blob)
})

/** Envoie un blob vers la boîte de réception Trameflash (dataURL si taille raisonnable, sinon métadonnées seules + téléchargement). */
export async function sendBlobToTrameflash(blob: Blob, name: string, fromApp: string): Promise<{ stored: boolean; downloaded: boolean }> {
  const dataUrl = await blobToDataUrl(blob)
  if (dataUrl.length <= HANDOFF_MAX_CHARS) {
    const { stored } = sendHandoff('trameflash', { fromApp, name, kind: blob.type.startsWith('audio/') ? 'audio' : blob.type.startsWith('video/') ? 'video' : 'image', mime: blob.type || 'application/octet-stream', dataUrl })
    return { stored, downloaded: false }
  }
  // trop gros pour localStorage : on enregistre la métadonnée et on télécharge le fichier
  sendHandoff('trameflash', { fromApp, name, kind: blob.type.startsWith('audio/') ? 'audio' : 'image', mime: blob.type || 'application/octet-stream', note: 'Fichier téléchargé séparément — à importer dans Trameflash' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return { stored: false, downloaded: true }
}
