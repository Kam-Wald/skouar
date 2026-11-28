import { PDFCheckBox, PDFDocument, PDFDropdown, PDFRadioGroup, PDFTextField, type PDFField } from 'pdf-lib'

export interface FormFieldInfo {
  name: string
  type: 'text' | 'check' | 'list' | 'radio' | 'other'
  value: string | boolean
  options?: string[]
  page: number
  rect: { x: number; y: number; width: number; height: number }
}

export function detectFields(doc: PDFDocument): FormFieldInfo[] {
  const pages = doc.getPages()
  const out: FormFieldInfo[] = []
  for (const f of doc.getForm().getFields()) {
    const name = f.getName()
    const w0 = f.acroField.getWidgets()[0]
    let rect = { x: 0, y: 0, width: 0, height: 0 }
    let page = 1
    if (w0) {
      const r = w0.getRectangle()
      rect = { x: r.x, y: r.y, width: r.width, height: r.height }
      const pref = w0.P()
      if (pref) {
        const idx = pages.findIndex((p) => p.ref === pref)
        if (idx >= 0) page = idx + 1
      }
    }
    if (f instanceof PDFTextField) out.push({ name, type: 'text', value: f.getText() ?? '', page, rect })
    else if (f instanceof PDFCheckBox) out.push({ name, type: 'check', value: f.isChecked(), page, rect })
    else if (f instanceof PDFDropdown) out.push({ name, type: 'list', value: (f.getSelected() ?? []).join(', '), options: f.getOptions(), page, rect })
    else if (f instanceof PDFRadioGroup) out.push({ name, type: 'radio', value: f.getSelected() ?? '', options: f.getOptions(), page, rect })
    else out.push({ name, type: 'other', value: '', page, rect })
  }
  return out
}

export function applyFieldValue(doc: PDFDocument, name: string, value: string | boolean): boolean {
  let f: PDFField
  try {
    f = doc.getForm().getField(name)
  } catch {
    return false
  }
  if (f instanceof PDFTextField) f.setText(String(value))
  else if (f instanceof PDFCheckBox) {
    if (value) f.check()
    else f.uncheck()
  } else if (f instanceof PDFDropdown) f.select(String(value))
  else if (f instanceof PDFRadioGroup) f.select(String(value))
  else return false
  return true
}

export async function saveFilledForm(doc: PDFDocument, fontUrl: string): Promise<Uint8Array> {
  const form = doc.getForm()
  try {
    const res = await fetch(fontUrl)
    if (res.ok) {
      form.updateFieldAppearances(await doc.embedFont(await res.arrayBuffer()))
    } else {
      form.updateFieldAppearances()
    }
  } catch {
    form.updateFieldAppearances()
  }
  return doc.save()
}
