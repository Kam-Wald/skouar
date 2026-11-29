import type { TextCache } from './search'
import type { MargeAnnot, MargePageNote } from './store'

export function textUnderRects(cache: TextCache, rects: [number, number, number, number][]): string {
  const parts: string[] = []
  cache.items.forEach((it) => {
    const t = it.transform
    const x = t[4]
    const y = t[5]
    const w = it.width
    const h = Math.abs(t[3]) || 10
    for (const [rx, ry, rw, rh] of rects) {
      if (x < rx + rw && x + w > rx && y < ry + rh && y + h > ry) {
        parts.push(it.str)
        break
      }
    }
  })
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

export function buildReadingList(title: string, annots: MargeAnnot[], pageNotes: MargePageNote[], pageTexts: Map<number, TextCache>): string {
  const lines: string[] = []
  lines.push(`# Fiche de lecture — ${title}`)
  lines.push('')
  lines.push(`Générée le ${new Date().toLocaleDateString('fr-FR')} — Skouar · Marge (100 % local)`)
  lines.push('')
  const byPage = new Map<number, string[]>()
  const push = (page: number, line: string): void => {
    let arr = byPage.get(page)
    if (!arr) {
      arr = []
      byPage.set(page, arr)
    }
    arr.push(line)
  }
  for (const a of [...annots].sort((x, y) => x.page - y.page || x.at - y.at)) {
    if (a.type === 'hl') {
      const rects =
        a.rects ?? (a.x !== undefined && a.w !== undefined ? [[a.x, a.y ?? 0, a.w, a.h ?? 0] as [number, number, number, number]] : [])
      const cache = pageTexts.get(a.page)
      const txt = cache && rects.length ? textUnderRects(cache, rects) : ''
      push(a.page, txt ? `> ${txt}` : '> (surlignage)')
    } else if (a.type === 'note' || a.type === 'text') {
      if (a.text && a.text !== '…') push(a.page, `- ${a.text}`)
    } else if (a.type === 'stamp' && a.text) {
      push(a.page, `- tampon : ${a.text}`)
    }
  }
  for (const n of [...pageNotes].sort((x, y) => x.page - y.page || x.at - y.at)) {
    push(n.page, `- note de page : ${n.text}`)
  }
  const pages = [...byPage.keys()].sort((a, b) => a - b)
  if (!pages.length) lines.push('_Aucune annotation pour l’instant._')
  for (const p of pages) {
    lines.push(`## Page ${p}`)
    lines.push('')
    for (const l of byPage.get(p)!) lines.push(l)
    lines.push('')
  }
  return lines.join('\n').trim() + '\n'
}
