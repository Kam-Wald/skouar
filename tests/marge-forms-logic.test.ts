import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { detectFields, applyFieldValue, saveFilledForm } from '../src/apps/marge/forms'

async function makeFormPdf() {
  const d = await PDFDocument.create()
  const p1 = d.addPage([300, 400])
  const p2 = d.addPage([300, 400])
  const form = d.getForm()
  const tf = form.createTextField('nom')
  tf.addToPage(p1, { x: 20, y: 350, width: 150, height: 18 })
  const cb = form.createCheckBox('ok')
  cb.addToPage(p1, { x: 20, y: 300, width: 14, height: 14 })
  const dd = form.createDropdown('choix')
  dd.addOptions(['a', 'b', 'c'])
  dd.addToPage(p2, { x: 20, y: 300, width: 120, height: 18 })
  const rg = form.createRadioGroup('grp')
  rg.addOptionToPage('x', p2, { x: 20, y: 250, width: 14, height: 14 })
  rg.addOptionToPage('y', p2, { x: 40, y: 250, width: 14, height: 14 })
  return d
}

describe('marge — formulaires (logique pure, pdf-lib réel)', () => {
  it('detectFields : détecte texte / case / liste / radio avec page et rectangle', async () => {
    const fields = detectFields(await makeFormPdf())
    expect(fields.map((f) => f.name).sort()).toEqual(['choix', 'grp', 'nom', 'ok'])
    const nom = fields.find((f) => f.name === 'nom')!
    expect(nom.type).toBe('text')
    expect(nom.page).toBe(1)
    expect(nom.rect.width).toBeGreaterThan(140)
    expect(nom.rect.height).toBeGreaterThan(15)
    expect(fields.find((f) => f.name === 'ok')!.type).toBe('check')
    const choix = fields.find((f) => f.name === 'choix')!
    expect(choix.type).toBe('list')
    expect(choix.page).toBe(2)
    expect(choix.options).toEqual(['a', 'b', 'c'])
    expect(fields.find((f) => f.name === 'grp')!.type).toBe('radio')
  })

  it('applyFieldValue : applique texte (accents FR), case, liste, radio ; champ inconnu → false', async () => {
    const d = await makeFormPdf()
    expect(applyFieldValue(d, 'nom', 'Camille éàü')).toBe(true)
    expect(applyFieldValue(d, 'ok', true)).toBe(true)
    expect(applyFieldValue(d, 'choix', 'b')).toBe(true)
    expect(applyFieldValue(d, 'grp', 'y')).toBe(true)
    expect(applyFieldValue(d, 'inexistant', 'x')).toBe(false)
    const form = d.getForm()
    expect((form.getField('nom') as unknown as { getText(): string | undefined }).getText()).toBe('Camille éàü')
    expect((form.getField('ok') as unknown as { isChecked(): boolean }).isChecked()).toBe(true)
    expect((form.getField('choix') as unknown as { getSelected(): string[] }).getSelected()).toEqual(['b'])
    expect((form.getField('grp') as unknown as { getSelected(): string | undefined }).getSelected()).toBe('y')
  })

  it('saveFilledForm : les valeurs sont persistées dans le PDF (relecture du fichier)', async () => {
    const d = await makeFormPdf()
    applyFieldValue(d, 'nom', 'Camille éà')
    applyFieldValue(d, 'ok', true)
    const bytes = await saveFilledForm(d, '')
    const d2 = await PDFDocument.load(bytes)
    const fields = detectFields(d2)
    expect(fields.find((f) => f.name === 'nom')!.value).toBe('Camille éà')
    expect(fields.find((f) => f.name === 'ok')!.value).toBe(true)
  })

  it('detectFields : PDF sans formulaire → liste vide', async () => {
    const d = await PDFDocument.create()
    d.addPage([100, 100])
    expect(detectFields(d)).toEqual([])
  })
})
