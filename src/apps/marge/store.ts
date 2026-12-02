import { createAppDb, uid } from '../../shared/db'
import { duplicateTitle } from './logic'
export { uid }

export interface MargeDoc {
  id: string
  title: string
  data: Blob
  pages: number
  updatedAt: number
  lastPage?: number
  rotation?: number
  folderId?: string
}

export type MargeAnnotType = 'hl' | 'ink' | 'note' | 'text' | 'sign' | 'arrow' | 'circle' | 'stamp'

export interface MargeAnnot {
  id: string
  docId: string
  page: number
  type: MargeAnnotType
  x?: number
  y?: number
  w?: number
  h?: number
  x2?: number
  y2?: number
  rects?: [number, number, number, number][]
  points?: [number, number][]
  color: string
  text?: string
  size?: number
  dataUrl?: string
  at: number
}

export interface MargePageNote {
  id: string
  docId: string
  page: number
  text: string
  at: number
}

export interface MargeFolder {
  id: string
  name: string
  icon: string
  color: string
  at: number
}

export interface MargeSignature {
  id: string
  name: string
  dataUrl: string
  at: number
}

export const db = createAppDb('skouar-marge', [
  {
    version: 1,
    stores: {
      kv: 'key',
      docs: 'id, title, folderId, updatedAt',
      annots: 'id, docId, page',
      pageNotes: 'id, docId, page',
      folders: 'id, name',
      signatures: 'id, name'
    }
  },
  {
    version: 2,
    stores: {
      ocr: 'id, docId, page'
    }
  }
])

export interface MargeOcrRow {
  id: string
  docId: string
  page: number
  text: string
  /** signature du document au moment de la reconnaissance — invalide si le doc change */
  docSig: string
  at: number
  inGlobalSearch: boolean
}

type MargeDocRow = Omit<MargeDoc, 'data'> & { data: ArrayBuffer }

const toRow = async (d: MargeDoc): Promise<MargeDocRow> => ({ ...d, data: await d.data.arrayBuffer() })
const toDoc = (r: MargeDocRow): MargeDoc => ({ ...r, data: new Blob([r.data], { type: 'application/pdf' }) })

export const kvT = db.table<{ key: string } & Record<string, unknown>, string>('kv')
export const docsT = db.table<MargeDocRow, string>('docs')
export const annotsT = db.table<MargeAnnot, string>('annots')
export const pageNotesT = db.table<MargePageNote, string>('pageNotes')
export const foldersT = db.table<MargeFolder, string>('folders')
export const signaturesT = db.table<MargeSignature, string>('signatures')
export const ocrT = db.table<MargeOcrRow, string>('ocr')

export async function listOcrOf(docId: string): Promise<MargeOcrRow[]> {
  return ocrT.where('docId').equals(docId).toArray()
}

export async function saveOcrRows(rows: MargeOcrRow[]): Promise<void> {
  if (rows.length) await ocrT.bulkPut(rows)
}

export async function deleteOcrOf(docId: string): Promise<void> {
  const rows = await listOcrOf(docId)
  if (rows.length) await ocrT.bulkDelete(rows.map((r) => r.id))
}

export async function setOcrGlobalSearch(docId: string, inGlobalSearch: boolean): Promise<void> {
  const rows = await listOcrOf(docId)
  await ocrT.bulkPut(rows.map((r) => ({ ...r, inGlobalSearch })))
}

export async function listDocs(): Promise<MargeDoc[]> {
  return (await docsT.orderBy('updatedAt').reverse().toArray()).map(toDoc)
}

export interface ReadingProgress {
  id: string
  title: string
  lastPage: number
  pages: number
}

// Index léger des reprises de lecture dans kv : le lanceur ne lit JAMAIS les binaires
// des PDF (lot 5). La source de vérité reste docs.lastPage ; kv n'est qu'un index.
const READING_PREFIX = 'reading:'
const READING_MIGRATED = 'reading:migrated'

interface ReadingIndexEntry extends ReadingProgress {
  key: string
  updatedAt: number
}

async function syncReadingIndex(row: MargeDocRow | undefined): Promise<void> {
  if (!row) return
  const key = `${READING_PREFIX}${row.id}`
  const lastPage = row.lastPage ?? 0
  if (lastPage > 1 && lastPage <= row.pages) {
    await kvT.put({ key, id: row.id, title: row.title, lastPage, pages: row.pages, updatedAt: row.updatedAt })
  } else {
    await kvT.delete(key)
  }
}

async function migrateReadingIndex(): Promise<void> {
  if (await kvT.get(READING_MIGRATED)) return
  const rows = await docsT.toArray()
  for (const r of rows) await syncReadingIndex(r)
  await kvT.put({ key: READING_MIGRATED, at: Date.now() })
}

export async function listReadingProgress(): Promise<ReadingProgress[]> {
  await migrateReadingIndex()
  const rows = (await kvT.where('key').startsWith(READING_PREFIX).toArray()) as unknown as ReadingIndexEntry[]
  return rows
    .filter((r) => !!r.id && (r.lastPage ?? 0) > 1 && (r.lastPage ?? 0) <= r.pages)
    .sort((a, b) => b.lastPage / b.pages - a.lastPage / a.pages || b.updatedAt - a.updatedAt)
    .map((r) => ({ id: r.id, title: r.title, lastPage: r.lastPage, pages: r.pages }))
}

export async function addDoc(d: MargeDoc): Promise<void> {
  const row = await toRow(d)
  await docsT.put(row)
  await syncReadingIndex(row)
}

export async function updateDoc(id: string, patch: Partial<Omit<MargeDoc, 'data'>>): Promise<void> {
  await docsT.update(id, patch)
  await syncReadingIndex(await docsT.get(id))
}

export async function replaceDocData(id: string, data: Blob): Promise<void> {
  const row = await docsT.get(id)
  if (!row) return
  const next = { ...row, data: await data.arrayBuffer(), updatedAt: Date.now() }
  await docsT.put(next)
  await syncReadingIndex(next)
}

export async function listAnnots(docId: string): Promise<MargeAnnot[]> {
  return annotsT.where('docId').equals(docId).toArray()
}

export async function listPageNotes(docId: string): Promise<MargePageNote[]> {
  return pageNotesT.where('docId').equals(docId).toArray()
}

export async function putPageNote(n: MargePageNote): Promise<void> {
  await pageNotesT.put(n)
}

export async function deletePageNote(id: string): Promise<void> {
  await pageNotesT.delete(id)
}

export async function restoreDoc(doc: MargeDoc, annots: MargeAnnot[], notes: MargePageNote[]): Promise<void> {
  const row = await toRow(doc)
  await docsT.put(row)
  await syncReadingIndex(row)
  await annotsT.bulkPut(annots)
  await pageNotesT.bulkPut(notes)
}

export async function putAnnot(a: MargeAnnot): Promise<void> {
  await annotsT.put(a)
}

export async function replaceAnnots(docId: string, annots: MargeAnnot[]): Promise<void> {
  await annotsT.where('docId').equals(docId).delete()
  await annotsT.bulkPut(annots.map((a) => ({ ...a, id: uid(), docId })))
}

export async function restoreAnnots(docId: string, annots: MargeAnnot[]): Promise<void> {
  await annotsT.where('docId').equals(docId).delete()
  await annotsT.bulkPut(annots)
}

export async function deleteAnnot(id: string): Promise<void> {
  await annotsT.delete(id)
}

export async function listSignatures(): Promise<MargeSignature[]> {
  const all = await signaturesT.toArray()
  return all.sort((a, b) => a.at - b.at)
}

export async function putSignature(s: MargeSignature): Promise<void> {
  await signaturesT.put(s)
}

export async function deleteSignature(id: string): Promise<void> {
  await signaturesT.delete(id)
}

export async function deleteDoc(id: string): Promise<void> {
  await annotsT.where('docId').equals(id).delete()
  await pageNotesT.where('docId').equals(id).delete()
  await docsT.delete(id)
  await kvT.delete(`${READING_PREFIX}${id}`)
}

export async function listFolders(): Promise<MargeFolder[]> {
  const all = await foldersT.toArray()
  return all.sort((a, b) => a.at - b.at)
}

export async function addFolder(f: MargeFolder): Promise<void> {
  await foldersT.put(f)
}

export async function deleteFolderCascade(id: string): Promise<void> {
  await docsT.where('folderId').equals(id).modify({ folderId: undefined })
  await foldersT.delete(id)
}

export async function setDocFolder(docId: string, folderId: string | null): Promise<void> {
  await docsT
    .where('id')
    .equals(docId)
    .modify({ folderId: folderId ?? undefined, updatedAt: Date.now() })
}

export async function duplicateDoc(d: MargeDoc): Promise<MargeDoc> {
  const copy: MargeDoc = {
    ...d,
    id: uid(),
    title: duplicateTitle(d.title),
    updatedAt: Date.now(),
    lastPage: undefined,
    folderId: d.folderId
  }
  await addDoc(copy)
  return copy
}
