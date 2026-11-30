// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { wrap, buildPdf, htmlToLines, bookPdfLines, chapterPdfLines, pdfOptsFromState, paginate, type Line } from '../src/apps/skrid/pdf'
import type { SkridState } from '../src/apps/skrid/store'

const toStr = (b: Uint8Array): string => Array.from(b).map((c) => String.fromCharCode(c)).join('')

describe('skrid pdf.ts (maison, CDC 11.B)', () => {
  it('wrap : découpe selon la largeur, jamais vide', () => {
    const long = 'mot '.repeat(200).trim()
    const lines = wrap(long, 11, 0)
    expect(lines.length).toBeGreaterThan(1)
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(97)
    expect(wrap('', 11, 0)).toEqual([''])
    expect(wrap('un deux', 11, 0)).toEqual(['un deux'])
  })

  it('buildPdf : octets PDF valides (en-tête, xref, catalogue, EOF)', () => {
    const lines: Line[] = [{ text: 'Bonjour', size: 11, font: 1, indent: 0, gapBefore: 0 }]
    const bytes = buildPdf(lines)
    const s = toStr(bytes)
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    expect(s).toContain('/Type /Catalog')
    expect(s).toContain('xref')
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(s).toContain('Bonjour')
  })

  it('buildPdf : options xOfY, sommaire, page de garde, livret 2 colonnes', () => {
    const lines: Line[] = [
      { text: 'Livre', size: 26, font: 2, indent: 0, gapBefore: 0 },
      { text: 'Chapitre 1', size: 18, font: 2, indent: 0, gapBefore: 0, chapter: 'Chapitre 1' },
      { text: 'texte', size: 11, font: 1, indent: 0, gapBefore: 2 }
    ]
    const s = toStr(buildPdf(lines, { xOfY: true, bottomNum: true, toc: true, titlePage: true, titleText: 'Livre', pageBreakPerChapter: true }))
    expect(s).toContain('Page 1 sur')
    expect(s).toContain('Sommaire')
    expect(s).toContain('Chapitre 1')
    const livret = toStr(buildPdf(lines, { format: 'livret' }))
    expect(livret).toContain('/MediaBox [0 0 842 595]')
    const a5 = toStr(buildPdf(lines, { format: 'a5' }))
    expect(a5).toContain('/MediaBox [0 0 420 595]')
  })

  it('paginate : coupure de page quand y dépasse la marge', () => {
    const lines: Line[] = Array.from({ length: 200 }, (_, i) => ({ text: `ligne ${i}`, size: 11, font: 1, indent: 0, gapBefore: 2 }))
    const d = { vw: 595, vh: 842, pw: 595, ph: 842, m: 50, cols: 1, gutter: 0 }
    const { pages, chapters } = paginate(lines, d, [1, 2, 3], false)
    expect(pages.length).toBeGreaterThan(1)
    expect(chapters).toEqual([])
  })

  it('htmlToLines : titres, listes (puces/numérotées/à cocher), pre, hr, image, tableau', () => {
    const html =
      '<h1>Grand</h1><h2>Moyen</h2><p>para</p><ul><li>puce</li><li><input type="checkbox" checked> fait</li></ul><ol><li>un</li><li>deux</li></ol><pre>code\nligne2</pre><hr><img src="data:x"><table><tr><td>A</td><td>B</td></tr></table>'
    const lines: Line[] = []
    htmlToLines(html, lines)
    const texts = lines.map((l) => l.text)
    expect(lines.find((l) => l.text === 'Grand')?.size).toBe(15)
    expect(lines.find((l) => l.text === 'Grand')?.font).toBe(2)
    expect(texts.some((t) => t.startsWith('• puce'))).toBe(true)
    expect(texts.some((t) => t.startsWith('[x]'))).toBe(true)
    expect(texts.some((t) => t.startsWith('1. un'))).toBe(true)
    expect(texts.some((t) => t.startsWith('2. deux'))).toBe(true)
    expect(texts).toContain('code')
    expect(texts).toContain('ligne2')
    expect(texts.some((t) => t.startsWith('----'))).toBe(true)
    expect(texts).toContain('[Image]')
    expect(texts.some((t) => t.includes('A | B'))).toBe(true)
  })

  it('bookPdfLines : marqueurs de chapitre + page de garde du livre', () => {
    const st = { bookTitle: 'Mon livre', docs: [], currentId: null } as SkridState
    const lines = bookPdfLines(st, [{ id: 'a', title: 'Chapitre 1', content: '<p>hello</p>', updatedAt: 1 }], 5)
    expect(lines[0].text).toBe('Mon livre')
    expect(lines.find((l) => l.chapter === 'Chapitre 1')).toBeTruthy()
    expect(lines.some((l) => l.text.includes('5 mots'))).toBe(true)
    const chap = chapterPdfLines('Titre', 'Mon livre', '<p>corps</p>')
    expect(chap[0].text).toBe('Titre')
    expect(chap.some((l) => l.text.includes('corps'))).toBe(true)
  })

  it('pdfOptsFromState : défauts + options persistées', () => {
    const base = { bookTitle: 'L', docs: [], currentId: null } as SkridState
    const o = pdfOptsFromState(base)
    expect(o.topNum).toBe(true)
    expect(o.bottomNum).toBe(true)
    expect(o.format).toBe('a4')
    expect(o.footerText).toBeUndefined()
    const o2 = pdfOptsFromState({ ...base, pdfNumTop: false, pdf: { xOfY: true, footerTitle: true, format: 'livret', toc: true, pageBreak: true, titlePage: true, font: 'serif', margin: 60 } })
    expect(o2.topNum).toBe(false)
    expect(o2.xOfY).toBe(true)
    expect(o2.footerText).toBe('L')
    expect(o2.format).toBe('livret')
    expect(o2.toc).toBe(true)
    expect(o2.pageBreakPerChapter).toBe(true)
    expect(o2.titlePage).toBe(true)
    expect(o2.font).toBe('serif')
    expect(o2.margin).toBe(60)
  })
})
