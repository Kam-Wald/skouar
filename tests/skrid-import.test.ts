// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { arrayBuffer?: unknown }).arrayBuffer) {
  ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
    const self = this
    return new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(fr.result as ArrayBuffer)
      fr.onerror = () => rej(fr.error)
      fr.readAsArrayBuffer(self)
    })
  }
}
if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { stream?: unknown }).stream) {
  ;(Blob.prototype as unknown as { stream: () => ReadableStream }).stream = function (this: Blob) {
    const self = this
    return new ReadableStream({
      start(controller) {
        const fr = new FileReader()
        fr.onload = () => {
          controller.enqueue(new Uint8Array(fr.result as ArrayBuffer))
          controller.close()
        }
        fr.onerror = () => controller.error(fr.error)
        fr.readAsArrayBuffer(self)
      }
    })
  }
}
import { htmlFileToContent, importFile } from '../src/apps/skrid/import'
import { zipFiles } from '../src/shared/zip'
import * as store from '../src/apps/skrid/store'

const CT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`

const DOCXML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Titre importé</w:t></w:r></w:p>
<w:p><w:r><w:t>Bonjour</w:t></w:r><w:r><w:t> le monde</w:t></w:r></w:p>
<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>gras</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>item liste</w:t></w:r></w:p>
</w:body></w:document>`

async function makeDocx(): Promise<File> {
  const blob = await zipFiles([
    { name: '[Content_Types].xml', data: CT },
    { name: '_rels/.rels', data: RELS },
    { name: 'word/document.xml', data: DOCXML }
  ])
  return new File([blob], 'mon-test.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}

describe('skrid import (CDC 11.C)', () => {
  beforeEach(async () => {
    await store.clearAll()
    localStorage.clear()
  })

  it('htmlFileToContent : extrait le body et nettoie', () => {
    const c = htmlFileToContent('<html><head><title>x</title></head><body><h1>Titre</h1><p>Bonjour <b>monde</b></p></body></html>')
    expect(c).toContain('<h1>Titre</h1>')
    expect(c).toContain('Bonjour')
    expect(c).toContain('<b>monde</b>')
  })

  it('import .html : nouveau contenu + snapshot preImport posé', async () => {
    const f = new File(['<html><body><p>Salut Skrid</p></body></html>'], 'lettre.html', { type: 'text/html' })
    const r = await importFile(f)
    expect(r.title).toBe('lettre')
    expect(r.content).toContain('Salut Skrid')
    expect(r.warnings).toEqual([])
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
  })

  it('import .docx (mammoth embarqué, 100 % hors ligne) : titres, gras, texte', async () => {
    const f = await makeDocx()
    const r = await importFile(f)
    expect(r.title).toBe('mon-test')
    expect(r.content).toContain('Titre importé')
    expect(r.content).toContain('Bonjour le monde')
    expect(r.content).toMatch(/<b>gras<\/b>|<strong>gras<\/strong>/)
    expect(Array.isArray(r.warnings)).toBe(true)
  })
})
