import { plainText } from './blockEditing'
import { exportFile, parseMarkdown, toMarkdown } from './markdown'
import { loadMedia } from './media'
import { exportPagePdf } from './pdf'
import { newPage } from './store'
import type { Block, Page } from './types'

const filename = (page: Page) => page.title.replace(/[^\p{L}\p{N} _-]/gu, '_').trim() || 'Karneto'
const esc = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function htmlBlock(block: Block): Promise<string> {
  const text = esc(plainText(block.text))
  const children = (await Promise.all((block.children ?? []).map(htmlBlock))).join('')
  if (/^h[1-4]$/.test(block.type)) return `<${block.type}>${text}</${block.type}>`
  if (block.type === 'divider') return '<hr>'
  if (block.type === 'code') return `<pre>${text}</pre>`
  if (block.type === 'todo') return `<p>${block.done ? '☑' : '☐'} ${text}</p>`
  if (block.type === 'table') return `<table>${(block.table ?? []).map((row) => `<tr>${row.map((cell) => `<td>${esc(plainText(cell))}</td>`).join('')}</tr>`).join('')}</table>`
  if (block.db) return `<h2>${esc(block.db.title)}</h2><table><tr>${block.db.columns.map((column) => `<th>${esc(column.name)}</th>`).join('')}</tr>${block.db.rows.map((row) =>
    `<tr>${block.db!.columns.map((column) => `<td>${esc(String(row.cells[column.id] ?? ''))}</td>`).join('')}</tr>`).join('')}</table>`
  const media = await Promise.all((block.srcs ?? (block.src ? [block.src] : [])).map(async (source) => {
    if (/^https?:\/\//i.test(source)) return `<p><a href="${esc(source)}" rel="noreferrer">Référence externe</a></p>`
    const blob = source.startsWith('local:') ? await loadMedia(source) : undefined
    const inline = blob ? await dataUrl(blob) : source
    if (/^data:image\/(png|jpeg|gif|webp);base64,[\w+/=]+$/i.test(inline)) return `<img alt="${esc(block.fileName || 'Image')}" src="${inline}">`
    if (/^data:(audio|video)\/[\w.+-]+;base64,[\w+/=]+$/i.test(inline)) {
      const tag = inline.startsWith('data:audio/') ? 'audio' : 'video'
      return `<${tag} controls src="${inline}"></${tag}>`
    }
    if (blob) return `<p><a download="${esc(block.fileName ?? 'fichier')}" href="${esc(inline)}">${esc(block.fileName ?? 'Télécharger')}</a></p>`
    return ''
  }))
  return `${text ? `<p>${text}</p>` : ''}${media.join('')}${children}`
}

export async function exportPage(page: Page, format: 'md' | 'html' | 'pdf'): Promise<void> {
  if (format === 'pdf') return exportPagePdf(page)
  if (format === 'md') return exportFile(`${filename(page)}.md`, toMarkdown(page), 'text/markdown;charset=utf-8')
  const body = (await Promise.all(page.blocks.map(htmlBlock))).join('')
  const title = esc(page.title)
  exportFile(`${filename(page)}.html`, `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{max-width:48rem;margin:3rem auto;padding:0 1rem;font:18px/1.6 system-ui}img,video{max-width:100%}td,th{border:1px solid #ccc;padding:.4rem}table{border-collapse:collapse}pre{white-space:pre-wrap}</style><main><h1>${title}</h1>${body}</main></html>`, 'text/html;charset=utf-8')
}

export async function importPage(file: File): Promise<Page> {
  return { ...newPage(), ...parseMarkdown(await file.text(), file.name.replace(/\.md$/i, '')) }
}
