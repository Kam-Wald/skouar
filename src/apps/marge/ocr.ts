import { loadDoc } from './pdf'
import type { TextCache } from './search'

const BASE = import.meta.env.BASE_URL

export const OCR_CACHE = 'skouar-ocr'

/** Ressources servies depuis les assets de Skouar (jamais de CDN) — versions fixées. */
const OCR_CORE = `${BASE}ocr/tesseract-core-lstm.wasm.js`

export const OCR_ASSETS = [
  { name: 'worker.min.js', url: `${BASE}ocr/worker.min.js`, approx: 124 * 1024 },
  { name: 'tesseract-core-lstm.wasm.js', url: OCR_CORE, approx: 3938277 },
  { name: 'fra.traineddata.gz', url: `${BASE}ocr/fra.traineddata.gz`, approx: 6279601 }
] as const

export type OcrStatus = 'ready' | 'partial' | 'missing'

/** « Prêt hors ligne » uniquement si toutes les ressources sont bien en cache. */
export async function ocrStatus(): Promise<OcrStatus> {
  if (!('caches' in window)) return 'missing'
  try {
    const cache = await caches.open(OCR_CACHE)
    let found = 0
    for (const a of OCR_ASSETS) {
      const hit = await cache.match(a.url)
      if (hit) found++
    }
    if (found === OCR_ASSETS.length) return 'ready'
    if (found > 0) return 'partial'
    return 'missing'
  } catch {
    return 'missing'
  }
}

export async function ocrCacheSize(): Promise<number> {
  if (!('caches' in window)) return 0
  try {
    const cache = await caches.open(OCR_CACHE)
    const keys = await cache.keys()
    let total = 0
    for (const k of keys) {
      const r = await cache.match(k)
      if (r) total += Number(r.headers.get('content-length') ?? 0)
    }
    return total
  } catch {
    return 0
  }
}

/** Télécharge moteur + modèle via le service worker (cache runtime `skouar-ocr`). */
export async function prepareOcr(onProgress?: (done: number, total: number, name: string) => void): Promise<{ ok: boolean; bytes: number }> {
  let done = 0
  let bytes = 0
  for (const a of OCR_ASSETS) {
    const res = await fetch(a.url)
    if (!res.ok) throw new Error(`Ressource OCR indisponible : ${a.name} (${res.status})`)
    const buf = await res.arrayBuffer()
    bytes += buf.byteLength
    done++
    onProgress?.(done, OCR_ASSETS.length, a.name)
  }
  const st = await ocrStatus()
  return { ok: st === 'ready', bytes }
}

export async function removeOcrResources(): Promise<void> {
  if ('caches' in window) await caches.delete(OCR_CACHE)
}

/** Une page a du texte exploitable si la couche PDF en contient assez. */
export function pageHasText(c: TextCache | undefined): boolean {
  return !!c && c.text.trim().length >= 20
}

export interface OcrRunOptions {
  pages: number[]
  onProgress?: (done: number, total: number, page: number) => void
  aborted?: { value: boolean }
  maxDim?: number
}

/** Reconnaissance locale d'un PDF (pages choisies), une page à la fois, annulable. */
export async function runOcr(docData: ArrayBuffer, opts: OcrRunOptions): Promise<Map<number, string>> {
  const { createWorker } = await import('tesseract.js')
  const d = await loadDoc(docData)
  const worker = await createWorker('fra', 1, {
    workerPath: `${BASE}ocr/worker.min.js`,
    corePath: OCR_CORE,
    langPath: `${BASE}ocr/`,
    gzip: true,
    logger: () => {}
  })
  const out = new Map<number, string>()
  try {
    for (const p of opts.pages) {
      if (opts.aborted?.value) break
      const pg = await d.getPage(p)
      const vp = pg.getViewport({ scale: 1 })
      const scale = Math.min(2.5, (opts.maxDim ?? 2200) / Math.max(vp.width, vp.height))
      const v2 = pg.getViewport({ scale })
      const cv = document.createElement('canvas')
      cv.width = Math.max(1, Math.floor(v2.width))
      cv.height = Math.max(1, Math.floor(v2.height))
      const ctx = cv.getContext('2d')
      if (!ctx) continue
      await pg.render({ canvasContext: ctx, viewport: v2 }).promise
      const { data } = await worker.recognize(cv)
      out.set(p, (data.text ?? '').trim())
      opts.onProgress?.(out.size, opts.pages.length, p)
      cv.width = 1
      cv.height = 1
    }
  } finally {
    await worker.terminate()
    await d.destroy()
  }
  return out
}

export function docSignature(doc: { updatedAt: number; size: number }): string {
  return `${doc.updatedAt}:${doc.size}`
}
