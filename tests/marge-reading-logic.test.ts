import { describe, it, expect } from 'vitest'
import { buildReadingList, textUnderRects } from '../src/apps/marge/reading'
import type { TextCache } from '../src/apps/marge/search'
import type { MargeAnnot, MargePageNote } from '../src/apps/marge/store'

const item = (str: string, x: number, y: number): TextCache['items'][number] => ({ str, transform: [1, 0, 0, -1, x, y], width: 30, height: 10 })

const cache: TextCache = {
  text: 'Bonjour le monde encore ',
  starts: [0, 8, 11, 17],
  items: [item('Bonjour', 10, 100), item('le', 50, 100), item('monde', 70, 100), item('encore', 10, 130)]
}

describe('marge — fiche de lecture (logique pure)', () => {
  it('textUnderRects : extrait les items dont la boîte croise un rect (coords PDF)', () => {
    expect(textUnderRects(cache, [[10, 95, 40, 15]])).toBe('Bonjour')
    expect(textUnderRects(cache, [[10, 95, 90, 15]])).toBe('Bonjour le monde')
    expect(textUnderRects(cache, [[10, 125, 40, 15]])).toBe('encore')
    expect(textUnderRects(cache, [[500, 500, 10, 10]])).toBe('')
  })

  it('buildReadingList : markdown par page, surlignages cités + notes + tampons, trié par page', () => {
    const annots: MargeAnnot[] = [
      { id: 'a1', docId: 'd', page: 2, type: 'hl', rects: [[10, 95, 90, 15]], color: '#ffd54a', at: 2 },
      { id: 'a2', docId: 'd', page: 1, type: 'text', x: 5, y: 5, color: '#000', text: 'Idée clé du chapitre', at: 1 },
      { id: 'a3', docId: 'd', page: 1, type: 'note', x: 5, y: 20, color: '#000', text: 'à creuser', at: 3 },
      { id: 'a4', docId: 'd', page: 2, type: 'stamp', x: 5, y: 5, color: '#000', text: '✅ Lu', at: 4 }
    ]
    const notes: MargePageNote[] = [{ id: 'n1', docId: 'd', page: 2, text: 'page importante', at: 5 }]
    const md = buildReadingList('rapport.pdf', annots, notes, new Map([[2, cache], [1, cache]]))
    expect(md).toContain('# Fiche de lecture — rapport.pdf')
    expect(md.indexOf('## Page 1')).toBeLessThan(md.indexOf('## Page 2'))
    expect(md).toContain('## Page 1')
    expect(md).toContain('- Idée clé du chapitre')
    expect(md).toContain('- à creuser')
    expect(md).toContain('> Bonjour le monde')
    expect(md).toContain('- tampon : ✅ Lu')
    expect(md).toContain('- note de page : page importante')
  })

  it('buildReadingList : sans annotations → message dédié', () => {
    const md = buildReadingList('vide.pdf', [], [], new Map())
    expect(md).toContain('Aucune annotation')
    expect(md).not.toContain('## Page')
  })
})
