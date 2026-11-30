// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { splitBlocks, estimateHeight, paginateBlocks, resolvePageTokens, PAGE_H_PX } from '../src/apps/skrid/pagination'
import { cycleCaseText, extractToc, FR_CHARS, filterChars } from '../src/apps/skrid/editor'
import { filterEmojis, EMOJI_CATS } from '../src/apps/skrid/emoji'
import { tableToChartData, chartDataToCsv, csvToChartData, chartDivHtml, parseChartDiv, DEFAULT_CHART_TABLE } from '../src/apps/skrid/charts'
import { parseRelations, buildGraph, sortEvents } from '../src/apps/skrid/graph'
import { htmlToLines, chapterPdfLines, buildPdf, type Line } from '../src/apps/skrid/pdf'
import type { SkridDoc } from '../src/apps/skrid/store'

const toStr = (b: Uint8Array): string => Array.from(b).map((c) => String.fromCharCode(c)).join('')

describe('skrid S6 — modules purs', () => {
  it('pagination : splitBlocks découpe en blocs de haut niveau', () => {
    const blocks = splitBlocks('<h1>Titre</h1><p>Un</p><p>Deux</p>texte nu')
    expect(blocks.length).toBe(4)
    expect(blocks[0]).toContain('<h1>')
    expect(blocks[3]).toBe('<p>texte nu</p>')
    expect(splitBlocks('')).toEqual(['<p></p>'])
  })

  it('pagination : estime les hauteurs et découpe en pages A4', () => {
    const h = estimateHeight('<p>bonjour</p>', 600, 16, 1.6)
    expect(h).toBeGreaterThan(20)
    expect(estimateHeight('<hr>', 600, 16, 1.6)).toBe(26)
    const long = Array.from({ length: 200 }, (_, i) => `<p>ligne numéro ${i} avec un peu de texte pour remplir la page</p>`).join('')
    const pages = paginateBlocks(long)
    expect(pages.length).toBeGreaterThan(2)
    expect(pages.flat().length).toBe(200)
    const one = paginateBlocks('<p>court</p>')
    expect(one.length).toBe(1)
  })

  it('pagination : resolvePageTokens remplace {titre}/{date}/{page}', () => {
    expect(resolvePageTokens('{titre} — p.{page} le {date}', { titre: 'Chapitre 1', date: '01/01/2025', page: 3 })).toBe('Chapitre 1 — p.3 le 01/01/2025')
  })

  it('casse : cycle Maj+F3 minuscule → MAJUSCULE → Capitalisée → minuscule', () => {
    expect(cycleCaseText('bonjour')).toBe('BONJOUR')
    expect(cycleCaseText('BONJOUR')).toBe('Bonjour')
    expect(cycleCaseText('Bonjour')).toBe('bonjour')
    expect(cycleCaseText('')).toBe('')
  })

  it('sommaire : extractToc ne garde que H1/H2 non vides', () => {
    const toc = extractToc('<h1>Un</h1><h2>Deux</h2><h3>Trois</h3><p>x</p><h1>  </h1>')
    expect(toc).toEqual([
      { level: 1, text: 'Un' },
      { level: 2, text: 'Deux' }
    ])
  })

  it('palette FR : recherche par libellé ou caractère exact', () => {
    expect(FR_CHARS.length).toBeGreaterThanOrEqual(25)
    expect(filterChars('guillemet').map((x) => x.c)).toEqual(['«', '»'])
    expect(filterChars('€').map((x) => x.c)).toEqual(['€'])
    expect(filterChars('').length).toBe(FR_CHARS.length)
  })

  it('émojis : catégories + filtre', () => {
    expect(EMOJI_CATS.length).toBeGreaterThanOrEqual(4)
    expect(filterEmojis('').length).toBeGreaterThan(50)
    expect(filterEmojis('smileys').every((x) => x.cat === 'Smileys')).toBe(true)
    expect(filterEmojis('🐸').map((x) => x.e)).toEqual(['🐸'])
  })

  it('graphiques : table HTML → ChartData, CSV aller-retour, div data-chart', () => {
    const d = tableToChartData(DEFAULT_CHART_TABLE)
    expect(d.labels).toEqual(['A', 'B', 'C'])
    expect(d.series).toEqual([{ name: 'Série A', values: [4, 7, 2] }])
    const csv = chartDataToCsv(d)
    expect(csv.split('\n')[0]).toBe('Catégorie;Série A')
    const back = csvToChartData(csv)
    expect(back.labels).toEqual(['A', 'B', 'C'])
    expect(back.series[0].values).toEqual([4, 7, 2])
    const div = document.createElement('div')
    div.innerHTML = chartDivHtml({ type: 'bar', title: 'Test', data: d })
    const el = div.querySelector('.skrid-chart') as HTMLElement
    const parsed = parseChartDiv(el)
    expect(parsed?.type).toBe('bar')
    expect(parsed?.data.series[0].values).toEqual([4, 7, 2])
  })

  it('graphe : parseRelations + buildGraph (nœuds personnages, arêtes nommées, dédoublonnage)', () => {
    expect(parseRelations({ Relations: 'Lior : ami\nSolo' })).toEqual([
      { name: 'Lior', nature: 'ami' },
      { name: 'Solo', nature: '' }
    ])
    const docs: SkridDoc[] = [
      { id: 'p1', title: 'Aria', content: '', updatedAt: 1, kind: 'fiche', ficheType: 'perso', fields: { Nom: 'Aria', Relations: 'Lior : ami' } },
      { id: 'p2', title: 'Lior', content: '', updatedAt: 2, kind: 'fiche', ficheType: 'perso', fields: { Nom: 'Lior', Relations: 'Aria : ennemi' } }
    ]
    const g = buildGraph(docs)
    expect(g.nodes.length).toBe(2)
    expect(g.nodes.map((n) => n.title).sort()).toEqual(['Aria', 'Lior'])
    expect(g.edges.length).toBe(2)
    expect(g.edges.map((e) => e.label).sort()).toEqual(['ami', 'ennemi'])
  })

  it('chronologie : sortEvents trie les fiches Événement par date FR, fallback updatedAt', () => {
    const docs: SkridDoc[] = [
      { id: 'e2', title: 'Bataille', content: '', updatedAt: 5, kind: 'fiche', ficheType: 'event', fields: { Date: '12/05/1944' } },
      { id: 'e1', title: 'Départ', content: '', updatedAt: 9, kind: 'fiche', ficheType: 'event', fields: { Date: '03/01/1940' } },
      { id: 'e3', title: 'Sans date', content: '', updatedAt: 1, kind: 'fiche', ficheType: 'event' },
      { id: 'p', title: 'Perso', content: '', updatedAt: 1, kind: 'fiche', ficheType: 'perso' }
    ]
    const ev = sortEvents(docs)
    expect(ev.map((d) => d.id)).toEqual(['e1', 'e2', 'e3'])
  })

  it('pdf : htmlToLines rend footnotes [n] + collecte les notes, sommaire et graphique en texte', () => {
    const html = '<h1>Titre</h1><p>texte<sup class="skrid-fn" data-fn="f1">1</sup> suite</p><div class="skrid-toc" data-toc></div><div class="skrid-chart" data-chart="' + encodeURIComponent(JSON.stringify({ type: 'pie', title: 'Répartition', data: { labels: ['A', 'B'], series: [{ name: 's', values: [3, 1] }] } })) + '"></div>'
    const lines: Line[] = []
    const footnotesOut: string[] = []
    htmlToLines(html, lines, { notes: { f1: 'ma note de bas de page' }, footnotesOut })
    const texts = lines.map((l) => l.text)
    expect(texts.some((t) => t.includes('texte[1] suite'))).toBe(true)
    expect(footnotesOut).toEqual(['ma note de bas de page'])
    expect(texts).toContain('Sommaire')
    expect(texts.some((t) => t.includes('Titre'))).toBe(true)
    expect(texts.some((t) => t.includes('A — 75%'))).toBe(true)
    const chap = chapterPdfLines('Page', 'Livre', html, { f1: 'ma note de bas de page' })
    const chapTexts = chap.map((l) => l.text)
    expect(chapTexts).toContain('Notes')
    expect(chapTexts.some((t) => t.includes('[1] ma note de bas de page'))).toBe(true)
    const bytes = buildPdf(chap)
    expect(toStr(bytes).startsWith('%PDF-1.4')).toBe(true)
  })
})
