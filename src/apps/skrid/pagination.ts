import { wrap } from './pdf'
import { stripHtml } from './extra'

export const PAGE_W_PX = 794
export const PAGE_H_PX = 1123
export const SHEET_PAD_PX = 64

export interface PaginateOpts {
  fontSize?: number
  lineHeight?: number
  marginTop?: number
  marginBottom?: number
}

export function splitBlocks(html: string): string[] {
  const div = document.createElement('div')
  div.innerHTML = html || ''
  const out: string[] = []
  for (const child of Array.from(div.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      if ((child.textContent ?? '').trim()) out.push(`<p>${(child.textContent ?? '').trim()}</p>`)
    } else {
      out.push((child as HTMLElement).outerHTML)
    }
  }
  return out.length ? out : ['<p></p>']
}

export function estimateHeight(blockHtml: string, sheetW: number, fontSize: number, lineHeight: number): number {
  const div = document.createElement('div')
  div.innerHTML = blockHtml
  const el = div.firstElementChild
  const tag = el?.tagName.toLowerCase() ?? 'p'
  if (tag === 'hr') return 26
  if (tag === 'img') return 180
  const text = stripHtml(blockHtml).trim()
  if (!text && tag !== 'pre' && tag !== 'table') return Math.round(fontSize * lineHeight)
  if (tag === 'pre') return Math.max(40, (el?.textContent ?? '').split('\n').length * 15 + 18)
  if (tag === 'table') return Math.max(50, (el?.querySelectorAll('tr').length ?? 1) * 26 + 16)
  if (tag === 'ul' || tag === 'ol') {
    const items = el?.querySelectorAll('li').length ?? 1
    return items * Math.round(fontSize * lineHeight * 1.2) + 8
  }
  const size = tag === 'h1' ? fontSize * 2 : tag === 'h2' ? fontSize * 1.6 : tag === 'h3' || tag === 'h4' ? fontSize * 1.3 : fontSize
  const lines = Math.max(1, wrap(text, Math.max(9, Math.round(size)), 0, sheetW, 0).length)
  const gap = tag.startsWith('h') ? 16 : 7
  return Math.round(lines * size * lineHeight + gap)
}

export function paginateBlocks(html: string, opts: PaginateOpts = {}): string[][] {
  const fontSize = opts.fontSize ?? 16
  const lineHeight = opts.lineHeight ?? 1.6
  const usable = PAGE_H_PX - (opts.marginTop ?? 90) - (opts.marginBottom ?? 80)
  const sheetW = PAGE_W_PX - 2 * SHEET_PAD_PX
  const pages: string[][] = [[]]
  let y = 0
  for (const b of splitBlocks(html)) {
    const h = estimateHeight(b, sheetW, fontSize, lineHeight)
    if (y + h > usable && pages[pages.length - 1].length > 0) {
      pages.push([b])
      y = h
    } else {
      pages[pages.length - 1].push(b)
      y += h
    }
  }
  return pages
}

export function resolvePageTokens(text: string, vars: { titre: string; date: string; page: number }): string {
  return (text ?? '').replaceAll('{titre}', vars.titre).replaceAll('{date}', vars.date).replaceAll('{page}', String(vars.page))
}
