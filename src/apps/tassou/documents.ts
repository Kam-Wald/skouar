import { mdToHtml, mdToTxt } from './markdown'
import { blobToU8 } from '../../shared/zip'
import { csvToJson, jsonToCsv } from './csv'

export async function textToPdf(title: string, text: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([595, 842])
  const size = 11
  const margin = 56
  const maxW = page.getWidth() - margin * 2
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let cur = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const trial = cur ? `${cur} ${word}` : word
      if (font.widthOfTextAtSize(trial, size) > maxW && cur) {
        lines.push(cur)
        cur = word
      } else cur = trial
    }
    lines.push(cur)
    lines.push('')
  }
  let y = page.getHeight() - margin
  page.drawText(title, { x: margin, y: y - 18, size: 16, font, color: rgb(0, 0, 0) })
  y -= 40
  for (const line of lines) {
    if (y < margin) {
      y = page.getHeight() - margin
    }
    if (line) page.drawText(line, { x: margin, y, size, font, color: rgb(0.1, 0.1, 0.1) })
    y -= size + 4
  }
  const bytes = await doc.save()
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

const htmlToText = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export interface DocResult {
  blob: Blob
  outFormat: string
}

export async function convertDocument(kind: 'txt' | 'md' | 'html' | 'csv' | 'json' | 'pdf', targetId: string, file: File, dpi?: 150 | 300): Promise<DocResult | { files: { name: string; blob: Blob }[]; outFormat: string }> {
  const text = new TextDecoder().decode(await blobToU8(file))
  switch (`${kind}->${targetId}`) {
    case 'txt->md':
      return { blob: new Blob([text], { type: 'text/markdown' }), outFormat: 'md' }
    case 'txt->html':
      return { blob: new Blob([`<!doctype html><html><head><meta charset="utf-8"></head><body><pre>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre></body></html>`], { type: 'text/html' }), outFormat: 'html' }
    case 'txt->pdf':
      return { blob: await textToPdf(file.name.replace(/\.[^.]+$/, ''), text), outFormat: 'pdf' }
    case 'md->html':
      return { blob: new Blob([mdToHtml(text)], { type: 'text/html' }), outFormat: 'html' }
    case 'md->txt':
      return { blob: new Blob([mdToTxt(text)], { type: 'text/plain' }), outFormat: 'txt' }
    case 'md->pdf':
      return { blob: await textToPdf(file.name.replace(/\.[^.]+$/, ''), mdToTxt(text)), outFormat: 'pdf' }
    case 'html->pdf':
      return { blob: await textToPdf(file.name.replace(/\.[^.]+$/, ''), htmlToText(text)), outFormat: 'pdf' }
    case 'csv->json':
      return { blob: new Blob([csvToJson(text)], { type: 'application/json' }), outFormat: 'json' }
    case 'json->csv':
      return { blob: new Blob([jsonToCsv(text)], { type: 'text/csv' }), outFormat: 'csv' }
    case 'pdf->jpeg':
    case 'pdf->png':
      return pdfToImages(file, targetId === 'jpeg' ? 'image/jpeg' : 'image/png', dpi ?? 150)
    default:
      throw new Error(`Conversion ${kind} → ${targetId} non prise en charge`)
  }
}

export const MAX_PDF_PAGES = 50
const MAX_PAGE_PIXELS = 25_000_000

export async function pdfToImages(file: File, mime: 'image/jpeg' | 'image/png', dpi: 150 | 300): Promise<{ files: { name: string; blob: Blob }[]; outFormat: string }> {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const buf = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: buf }).promise
  if (doc.numPages > MAX_PDF_PAGES) throw new Error(`PDF de ${doc.numPages} pages — plafond ${MAX_PDF_PAGES} pages`)
  const base = file.name.replace(/\.pdf$/i, '')
  const files: { name: string; blob: Blob }[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const scale = dpi / 72
    const viewport = page.getViewport({ scale })
    if (viewport.width * viewport.height > MAX_PAGE_PIXELS) throw new Error(`Page ${p} trop grande à ${dpi} dpi (${Math.round(viewport.width)}×${Math.round(viewport.height)} px)`)
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    const ctx = canvas.getContext('2d')!
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    await page.render({ canvasContext: ctx, viewport }).promise
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('rendu'))), mime, mime === 'image/jpeg' ? 0.85 : undefined))
    files.push({ name: `${base}-p${String(p).padStart(2, '0')}.${mime === 'image/jpeg' ? 'jpg' : 'png'}`, blob })
  }
  await doc.destroy()
  return { files, outFormat: mime === 'image/jpeg' ? 'jpeg' : 'png' }
}
