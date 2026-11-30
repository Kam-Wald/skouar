import { snapshotBeforeImport } from '../../shared/backup'
import { cleanHtml } from './editor'

export interface ImportResult {
  title: string
  content: string
  warnings: string[]
}

const readAsArrayBuffer = (file: File): Promise<ArrayBuffer> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as ArrayBuffer)
    r.onerror = () => rej(r.error)
    r.readAsArrayBuffer(file)
  })

const readAsText = (file: File): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result ?? ''))
    r.onerror = () => rej(r.error)
    r.readAsText(file, 'UTF-8')
  })

export function htmlFileToContent(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return cleanHtml(doc.body?.innerHTML ?? html)
}

export async function importFile(file: File): Promise<ImportResult> {
  await snapshotBeforeImport()
  const base = file.name.replace(/\.(docx|doc|html?|htm)$/i, '').trim() || 'Document importé'
  if (/\.docx$/i.test(file.name)) {
    const buf = await readAsArrayBuffer(file)
    const m = await import('mammoth')
    const input = { arrayBuffer: buf, buffer: buf } as unknown as Parameters<typeof m.convertToHtml>[0]
    const res = await m.convertToHtml(input)
    return {
      title: base,
      content: cleanHtml(res.value),
      warnings: (res.messages ?? []).map((x) => x.message).filter(Boolean)
    }
  }
  const text = await readAsText(file)
  return { title: base, content: htmlFileToContent(text), warnings: [] }
}
