import { stripHtml } from './extra'
import { extractToc } from './editor'
import { parseChartDiv } from './charts'
import type { SkridDoc, SkridState } from './store'

const PAGE_W = 595
const PAGE_H = 842
const MARGIN = 50

export interface Line {
  text: string
  size: number
  font: 1 | 2 | 3
  indent: number
  gapBefore: number
  center?: boolean
  chapter?: string
  tocRef?: number
}

export interface PdfOpts {
  topNum?: boolean
  bottomNum?: boolean
  xOfY?: boolean
  footerText?: string
  format?: 'a4' | 'a5' | 'livret'
  margin?: number
  font?: 'sans' | 'serif' | 'mono'
  toc?: boolean
  pageBreakPerChapter?: boolean
  titlePage?: boolean
  titleText?: string
}

function sanitize(s: string): string {
  return s
    .replace(/•/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[☐☑]/g, '[ ]')
    .replace(/[^\x00-\xFF]/g, '?')
}

function escPdf(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

export function wrap(text: string, size: number, indent: number, vw = PAGE_W, m = MARGIN): string[] {
  const maxChars = Math.max(20, Math.floor((vw - 2 * m - indent * 8) / (size * 0.5)))
  const words = text.split(/\s+/).filter(Boolean)
  const out: string[] = []
  let cur = ''
  for (const w of words) {
    if (!cur) cur = w
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w
    else {
      out.push(cur)
      cur = w
    }
  }
  if (cur) out.push(cur)
  return out.length ? out : ['']
}

interface Dims {
  vw: number
  vh: number
  pw: number
  ph: number
  m: number
  cols: number
  gutter: number
}

function dimsFor(opts?: PdfOpts): Dims {
  const m = opts?.margin ?? (opts?.format === 'a5' ? 40 : MARGIN)
  if (opts?.format === 'a5') return { vw: 420, vh: 595, pw: 420, ph: 595, m, cols: 1, gutter: 0 }
  if (opts?.format === 'livret') {
    const pw = 842
    const ph = 595
    const gutter = 24
    const colW = (pw - 2 * m - gutter) / 2
    return { vw: colW, vh: ph, pw, ph, m, cols: 2, gutter }
  }
  return { vw: PAGE_W, vh: PAGE_H, pw: PAGE_W, ph: PAGE_H, m, cols: 1, gutter: 0 }
}

function fontMap(font?: PdfOpts['font']): number[] {
  if (font === 'serif') return [4, 5, 3]
  if (font === 'mono') return [3, 6, 3]
  return [1, 2, 3]
}

export function paginate(lines: Line[], d: Dims, fm: number[], pageBreak: boolean): { pages: string[]; chapters: { title: string; vpage: number }[] } {
  const pages: string[] = []
  const chapters: { title: string; vpage: number }[] = []
  let cur = ''
  let y = d.vh - d.m
  let started = false
  for (const l of lines) {
    if (pageBreak && l.chapter && started) {
      pages.push(cur)
      cur = ''
      y = d.vh - d.m
    }
    const h = l.size + 4
    for (const w of wrap(l.text, l.size, l.indent, d.vw, d.m)) {
      if (y - h < d.m) {
        pages.push(cur)
        cur = ''
        y = d.vh - d.m
      }
      y -= h + (l.gapBefore || 0)
      if (y < d.m) {
        pages.push(cur)
        cur = ''
        y = d.vh - d.m
      }
      const x = l.center ? Math.max(0, (d.vw - w.length * l.size * 0.5) / 2) : l.indent
      cur += `BT /F${fm[l.font - 1]} ${l.size} Tf 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escPdf(sanitize(w))}) Tj ET\n`
    }
    if (l.chapter) chapters.push({ title: l.chapter, vpage: pages.length + 1 })
    started = true
  }
  pages.push(cur)
  return { pages, chapters }
}

export function buildPdf(lines: Line[], opts?: PdfOpts): Uint8Array {
  const d = dimsFor(opts)
  const fm = fontMap(opts?.font)
  let content = lines
  if (opts?.toc || opts?.titlePage) {
    const p1 = paginate(content, d, fm, !!opts?.pageBreakPerChapter)
    const head: Line[] = []
    if (opts?.titlePage && opts?.titleText) {
      head.push({ text: opts.titleText, size: 26, font: 2, indent: 0, gapBefore: Math.round(d.vh * 0.35), center: true })
      head.push({ text: '', size: 8, font: 1, indent: 0, gapBefore: 0 })
    }
    if (opts?.toc && p1.chapters.length) {
      head.push({ text: 'Sommaire', size: 16, font: 2, indent: 0, gapBefore: opts?.titlePage ? 30 : 10 })
      for (const c of p1.chapters) head.push({ text: c.title, size: 11, font: 1, indent: 12, gapBefore: 3, tocRef: c.vpage })
    }
    const headPages = paginate(head, d, fm, false).pages.length
    const headFinal = head.map((l) => (l.tocRef ? { ...l, text: `${l.text} — p. ${Math.ceil((headPages + l.tocRef) / d.cols)}` } : l))
    content = [...headFinal, ...content]
  }
  const vpages = paginate(content, d, fm, !!opts?.pageBreakPerChapter).pages
  const nPhys = Math.max(1, Math.ceil(vpages.length / d.cols))
  const pages: string[] = []
  for (let i = 0; i < nPhys; i++) {
    let s = ''
    for (let c = 0; c < d.cols; c++) {
      const v = vpages[i * d.cols + c]
      if (v === undefined) break
      const dx = d.m + c * (d.vw + d.gutter)
      s += `q 1 0 0 1 ${dx.toFixed(1)} 0 cm\n${v}Q\n`
    }
    pages.push(s)
  }
  if (opts?.topNum || opts?.bottomNum || opts?.footerText) {
    pages.forEach((pageContent, i) => {
      let s = pageContent
      const num = opts?.xOfY ? `Page ${i + 1} sur ${nPhys}` : String(i + 1)
      const xc = (d.pw / 2 - (num.length * 9 * 0.5) / 2).toFixed(1)
      if (opts?.bottomNum) s += `BT 0.45 0.45 0.45 rg /F1 9 Tf 1 0 0 1 ${xc} 24 Tm (${escPdf(sanitize(num))}) Tj ET\n`
      if (opts?.footerText) s += `BT 0.45 0.45 0.45 rg /F1 9 Tf 1 0 0 1 ${d.m} 24 Tm (${escPdf(sanitize(opts.footerText))}) Tj ET\n`
      if (opts?.topNum) s = `BT 0.45 0.45 0.45 rg /F1 9 Tf 1 0 0 1 ${xc} ${d.ph - 26} Tm (${String(i + 1)}) Tj ET\n0 g\n` + s
      pages[i] = s
    })
  }

  const bodies: string[] = []
  bodies.push('<< /Type /Catalog /Pages 2 0 R >>')
  bodies.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${nPhys} >>`)
  pages.forEach((pageContent, i) => {
    const pn = 3 + i * 2
    bodies.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${d.pw} ${d.ph}] /Resources << /Font << /F1 ${3 + nPhys * 2} 0 R /F2 ${4 + nPhys * 2} 0 R /F3 ${5 + nPhys * 2} 0 R /F4 ${6 + nPhys * 2} 0 R /F5 ${7 + nPhys * 2} 0 R /F6 ${8 + nPhys * 2} 0 R >> >> /Contents ${pn + 1} 0 R >>`
    )
    bodies.push(`<< /Length ${pageContent.length} >>\nstream\n${pageContent}endstream`)
  })
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>')
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>')
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>')

  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  bodies.forEach((b, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${b}\nendobj\n`
  })
  const xrefPos = out.length
  out += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`

  const bytes = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff
  return bytes
}

export interface HtmlToLinesFx {
  notes?: Record<string, string>
  tocEntries?: { level: number; text: string }[]
  footnotesOut?: string[]
}

export function htmlToLines(html: string, lines: Line[], fx?: HtmlToLinesFx): void {
  const div = document.createElement('div')
  div.innerHTML = html || ''
  const num = { n: 0 }
  const addText = (t: string, size: number, font: 1 | 2 | 3, indent: number, gap: number): void => {
    if (!t.trim()) return
    for (const w of wrap(t.trim(), size, indent)) lines.push({ text: w, size, font, indent, gapBefore: gap })
  }
  const inlineText = (el: HTMLElement): string => {
    const clone = el.cloneNode(true) as HTMLElement
    clone.querySelectorAll('sup.skrid-fn').forEach((sp) => {
      const n = (fx?.footnotesOut?.length ?? 0) + 1
      const cid = sp.getAttribute('data-fn') ?? ''
      if (fx?.footnotesOut) fx.footnotesOut.push(fx.notes?.[cid] ?? '')
      sp.replaceWith(document.createTextNode(`[${n}]`))
    })
    return stripHtml(clone.innerHTML)
  }
  const walk = (node: ChildNode): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      addText(node.textContent ?? '', 11, 1, 0, 2)
      return
    }
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (tag === 'sup' && el.classList.contains('skrid-fn')) {
      const n = (fx?.footnotesOut?.length ?? 0) + 1
      const cid = el.getAttribute('data-fn') ?? ''
      if (fx?.footnotesOut) fx.footnotesOut.push(fx.notes?.[cid] ?? '')
      addText(`[${n}]`, 8, 1, 0, 0)
      return
    }
    if (tag === 'div' && el.classList.contains('skrid-toc')) {
      const entries = fx?.tocEntries ?? extractToc(html)
      if (entries.length) {
        addText('Sommaire', 13, 2, 0, 8)
        for (const e of entries) addText(`${e.level === 1 ? '' : '  '}${e.text}`, 10, 1, e.level === 1 ? 8 : 16, 2)
      }
      return
    }
    if (tag === 'div' && el.classList.contains('skrid-chart')) {
      const c = parseChartDiv(el)
      if (c) {
        if (c.title) addText(c.title, 12, 2, 0, 6)
        if (c.type === 'pie') {
          const vals = c.data.series[0]?.values ?? []
          const total = vals.reduce((a, b) => a + Math.abs(b), 0) || 1
          c.data.labels.forEach((l, i) => addText(`${l} — ${Math.round((Math.abs(vals[i] ?? 0) / total) * 100)}%`, 10, 1, 8, 1))
        } else {
          const maxV = Math.max(1, ...c.data.series.flatMap((s2) => s2.values))
          c.data.labels.forEach((l, i) => {
            for (const s2 of c.data.series) {
              const v = s2.values[i] ?? 0
              addText(`${l} · ${s2.name} : ${'█'.repeat(Math.max(1, Math.round((Math.abs(v) / maxV) * 24)))} ${v}`, 10, 1, 8, 1)
            }
          })
        }
      }
      return
    }
    if (tag === 'ul' || tag === 'ol' || tag === 'blockquote' || tag === 'div' || tag === 'section' || tag === 'table' || tag === 'tbody' || tag === 'thead') {
      for (const c of Array.from(el.childNodes)) walk(c)
      return
    }
    if (tag === 'h1') addText(inlineText(el), 15, 2, 0, 10)
    else if (tag === 'h2') addText(inlineText(el), 13, 2, 0, 8)
    else if (tag === 'h3' || tag === 'h4') addText(inlineText(el), 12, 2, 0, 6)
    else if (tag === 'blockquote') addText(inlineText(el), 11, 1, 16, 4)
    else if (tag === 'li') {
      const cb = el.querySelector('input[type="checkbox"]')
      if (cb) addText(`${cb.hasAttribute('checked') || (cb as HTMLInputElement).checked ? '[x]' : '[ ]'} ${inlineText(el)}`, 11, 1, 16, 0)
      else if (el.closest('ol')) {
        num.n += 1
        addText(`${num.n}. ${inlineText(el)}`, 11, 1, 16, 0)
      } else addText(`• ${inlineText(el)}`, 11, 1, 16, 0)
    } else if (tag === 'pre') {
      for (const l of inlineText(el).split('\n')) lines.push({ text: l || ' ', size: 9, font: 3, indent: 12, gapBefore: 0 })
    } else if (tag === 'hr') lines.push({ text: '------------------------------', size: 10, font: 1, indent: 0, gapBefore: 8 })
    else if (tag === 'img') lines.push({ text: '[Image]', size: 10, font: 1, indent: 0, gapBefore: 4 })
    else if (tag === 'tr') addText(el.children.length ? Array.from(el.children).map((c) => inlineText(c as HTMLElement).trim()).filter(Boolean).join(' | ') : inlineText(el), 10, 1, 8, 1)
    else if (tag === 'br') lines.push({ text: '', size: 6, font: 1, indent: 0, gapBefore: 0 })
    else addText(inlineText(el), 11, 1, 0, 2)
  }
  for (const node of Array.from(div.childNodes)) walk(node)
}

export function safeFileName(s: string): string {
  return (s.trim() || 'sans-titre').replace(/[\\/:*?"<>|]/g, '-')
}

export function pdfOptsFromState(state: SkridState): PdfOpts {
  const p = state.pdf ?? {}
  return {
    topNum: state.pdfNumTop ?? true,
    bottomNum: state.pdfNumBottom ?? true,
    xOfY: p.xOfY ?? false,
    footerText: p.footerTitle ? state.bookTitle || 'Livre' : undefined,
    format: p.format ?? 'a4',
    margin: p.margin ?? (p.format === 'a5' ? 40 : undefined),
    font: p.font ?? 'sans',
    toc: p.toc ?? false,
    pageBreakPerChapter: p.pageBreak ?? false,
    titlePage: p.titlePage ?? false,
    titleText: state.bookTitle || 'Livre'
  }
}

export function chapterPdfLines(title: string, bookTitle: string, bodyHtml: string, notes?: Record<string, string>): Line[] {
  const footnotesOut: string[] = []
  const body: Line[] = []
  htmlToLines(bodyHtml, body, { notes, tocEntries: extractToc(bodyHtml), footnotesOut })
  const lines: Line[] = [
    { text: title, size: 20, font: 2, indent: 0, gapBefore: 0 },
    { text: `${bookTitle || 'Livre'} — Skrid · ${new Date().toLocaleDateString('fr-FR')}`, size: 9, font: 1, indent: 0, gapBefore: 4 },
    { text: '', size: 6, font: 1, indent: 0, gapBefore: 8 },
    ...body
  ]
  footnotesOut.forEach((t, i) => {
    if (i === 0) lines.push({ text: 'Notes', size: 12, font: 2, indent: 0, gapBefore: 14 })
    if (t.trim()) lines.push({ text: `[${i + 1}] ${t.trim()}`, size: 9, font: 1, indent: 8, gapBefore: 2 })
  })
  return lines
}

export function bookPdfLines(state: SkridState, docs: SkridDoc[], totalWords: number): Line[] {
  const lines: Line[] = [
    { text: state.bookTitle || 'Mon livre', size: 26, font: 2, indent: 0, gapBefore: 0 },
    { text: `Skrid — Skouar · ${new Date().toLocaleDateString('fr-FR')} · ${totalWords} mots`, size: 10, font: 1, indent: 0, gapBefore: 8 }
  ]
  docs.forEach((d, i) => {
    lines.push({ text: '', size: 8, font: 1, indent: 0, gapBefore: i === 0 ? 40 : 90 })
    lines.push({ text: d.title.trim() || 'Sans titre', size: 18, font: 2, indent: 0, gapBefore: 0, chapter: d.title.trim() || 'Sans titre' })
    htmlToLines(d.content, lines, { notes: d.footnotes, tocEntries: extractToc(d.content) })
  })
  return lines
}

export function downloadPdf(bytes: Uint8Array, filename: string): void {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function exportChapterPdf(title: string, bookTitle: string, bodyHtml: string, opts: PdfOpts, notes?: Record<string, string>): void {
  downloadPdf(buildPdf(chapterPdfLines(title, bookTitle, bodyHtml, notes), { ...opts, toc: false, titlePage: false }), `${safeFileName(title)}.pdf`)
}

export function exportBookPdf(state: SkridState, docs: SkridDoc[], totalWords: number, opts: PdfOpts): void {
  downloadPdf(buildPdf(bookPdfLines(state, docs, totalWords), opts), `${safeFileName(state.bookTitle || 'livre')}.pdf`)
}
