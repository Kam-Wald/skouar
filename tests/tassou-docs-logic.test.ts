import { describe, it, expect } from 'vitest'
import { parseCsv, serializeCsv, csvToJson, jsonToCsv, detectDelimiter } from '../src/apps/tassou/csv'
import { mdToHtml, mdToTxt } from '../src/apps/tassou/markdown'

describe('Tassou — CSV/JSON (pur)', () => {
  it('parse accents, zéros initiaux, cellules multilignes et guillemets', () => {
    const csv = 'id;nom;note\n00123;"Thé\nvert";4,5\n00124;Café;3,0\n'
    const t = parseCsv(csv)
    expect(t.header).toEqual(['id', 'nom', 'note'])
    expect(t.rows[0]).toEqual(['00123', 'Thé\nvert', '4,5'])
    expect(t.rows[1][0]).toBe('00124')
  })
  it('détecte le délimiteur', () => {
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',')
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';')
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t')
  })
  it('CSV → JSON garde les cellules comme chaînes', () => {
    const j = JSON.parse(csvToJson('id;prix\n00123;3,50\n'))
    expect(j[0]).toEqual({ id: '00123', prix: '3,50' })
  })
  it('JSON → CSV protège contre les formules et refuse l’imbriqué', () => {
    const csv = jsonToCsv(JSON.stringify([{ a: '=1+1', b: 'x' }, { a: '00123', b: 'y' }]))
    expect(csv).toContain("'=1+1")
    expect(csv).toContain('00123')
    expect(() => jsonToCsv(JSON.stringify([{ a: { x: 1 } }]))).toThrow()
    expect(() => jsonToCsv('{"a":1}')).toThrow()
  })
  it('aller-retour CSV stable', () => {
    const csv = 'a;b\n"x;y";z\n'
    expect(serializeCsv(parseCsv(csv))).toContain('"x;y"')
  })
})

describe('Tassou — Markdown (pur)', () => {
  it('md → HTML : titres, gras, liste, code, lien', () => {
    const html = mdToHtml('# Titre\n\n**gras** et *italique*\n\n- a\n- b\n\n```\ncode <x>\n```\n\n[lien](https://exemple.fr)')
    expect(html).toContain('<h1>Titre</h1>')
    expect(html).toContain('<strong>gras</strong>')
    expect(html).toContain('<li>a</li>')
    expect(html).toContain('<code>code &lt;x&gt;</code>')
    expect(html).toContain('<a href="https://exemple.fr">lien</a>')
  })
  it('md → TXT : texte brut', () => {
    expect(mdToTxt('# Titre\n\n- item **gras**')).toContain('Titre')
    expect(mdToTxt('# Titre\n\n- item **gras**')).toContain('• item gras')
    expect(mdToTxt('**a**')).not.toContain('**')
  })
})
