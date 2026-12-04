import { registerDb, uid } from '../../shared/db'
export { uid }
import Dexie, { type Table } from 'dexie'
import { pushVersion as pushVersionList, type SkridVersion } from './versions'
import type { SkridTabs } from './tabs'

export interface SkridDoc {
  id: string
  title: string
  content: string
  parentId?: string | null
  wordTarget?: number
  updatedAt: number
  comments?: Record<string, { text: string; at: number }>
  footnotes?: Record<string, string>
  kind?: 'chapter' | 'fiche' | 'memo'
  ficheType?: string
  fields?: Record<string, string>
  pinned?: boolean
  color?: string
}

export interface FicheType {
  id: string
  label: string
  icon: string
  fields: string[]
}

export const FICHE_TYPES: FicheType[] = [
  { id: 'perso', label: 'Personnage', icon: '🧍', fields: ['Nom', 'Âge', 'Rôle', 'Traits', 'Histoire', 'Relations', 'Notes'] },
  { id: 'lieu', label: 'Lieu', icon: '📍', fields: ['Nom', 'Type', 'Description', 'Ambiance', 'Notes'] },
  { id: 'objet', label: 'Objet', icon: '🎒', fields: ['Nom', 'Description', 'Importance', 'Notes'] },
  { id: 'creature', label: 'Créature', icon: '🐾', fields: ['Nom', 'Espèce', 'Description', 'Pouvoirs', 'Notes'] },
  { id: 'orga', label: 'Organisation', icon: '🏛️', fields: ['Nom', 'Type', 'Membres', 'But', 'Notes'] },
  { id: 'event', label: 'Événement', icon: '📅', fields: ['Nom', 'Date', 'Lieu', 'Résumé', 'Notes'] },
  { id: 'concept', label: 'Concept', icon: '💡', fields: ['Nom', 'Définition', 'Exemples', 'Notes'] },
  { id: 'citation', label: 'Citation', icon: '💬', fields: ['Auteur', 'Texte', 'Source', 'Contexte', 'Notes'] },
  { id: 'intrigue', label: 'Idée d’intrigue', icon: '🎬', fields: ['Accroche', 'Conflit', 'Enjeu', 'Résolution possible', 'Notes'] },
  { id: 'glossaire', label: 'Glossaire', icon: '📖', fields: ['Terme', 'Définition', 'Origine', 'Notes'] },
  { id: 'autre', label: 'Autre', icon: '📋', fields: ['Nom', 'Notes'] }
]

export const ficheTypeOf = (d: SkridDoc): FicheType => FICHE_TYPES.find((t) => t.id === d.ficheType) ?? FICHE_TYPES[0]

export const docIcon = (d: SkridDoc): string => (d.kind === 'memo' ? '📝' : d.kind === 'fiche' ? ficheTypeOf(d).icon : '📄')

export interface SkridPdfOpts {
  format?: 'a4' | 'a5' | 'livret'
  margin?: number
  font?: 'sans' | 'serif' | 'mono'
  toc?: boolean
  pageBreak?: boolean
  titlePage?: boolean
  xOfY?: boolean
  footerTitle?: boolean
}

export interface SkridState {
  bookTitle: string
  docs: SkridDoc[]
  currentId: string | null
  daily?: Record<string, number>
  pdfNumTop?: boolean
  pdfNumBottom?: boolean
  pdf?: SkridPdfOpts
  tabs?: SkridTabs
  pageHeader?: string
  pageFooter?: string
  zoom?: number
}

interface KvRow {
  key: string
  value: unknown
}

class SkridDb extends Dexie {
  kv!: Table<KvRow, string>
  constructor() {
    super('skouar-skrid')
    this.version(1).stores({ kv: 'key' })
    registerDb(this)
  }
}

export const db = new SkridDb()

export async function clearAll(): Promise<void> {
  await db.kv.clear()
}

export function createDoc(title: string, parentId: string | null = null): SkridDoc {
  return { id: uid(), title, content: '', parentId, updatedAt: Date.now() }
}

function isState(v: unknown): boolean {
  return !!v && typeof v === 'object' && Array.isArray((v as SkridState).docs)
}

function seedSkrid(mode: 'doc' | 'roman' = 'roman'): SkridState {
  const d = createDoc(mode === 'doc' ? 'Document 1' : 'Chapitre 1')
  d.content = '<p>Commence à écrire ici…</p><p>Ctrl+B / I / U pour mettre en forme. Le compteur de mots est en bas.</p>'
  return { bookTitle: mode === 'doc' ? 'Mes documents' : 'Mon livre', docs: [d], currentId: d.id }
}

export async function loadSkrid(): Promise<SkridState> {
  try {
    const row = await db.kv.get('state')
    if (row && isState(row.value)) return row.value as SkridState
  } catch {
    // IndexedDB indisponible : seed en mémoire, sans écriture
  }
  return seedSkrid()
}

export async function saveSkrid(state: SkridState): Promise<void> {
  await db.kv.put({ key: 'state', value: state })
}

export async function saveSkridBook(bookId: string | null, state: SkridState, isCurrent = true): Promise<void> {
  if (isCurrent) await db.kv.put({ key: 'state', value: state })
  if (bookId) await db.kv.put({ key: `book:${bookId}`, value: state })
}

export async function loadSkridSafe(): Promise<{ state: SkridState; ok: boolean }> {
  try {
    const row = await db.kv.get('state')
    if (row && isState(row.value)) return { state: row.value as SkridState, ok: true }
    if (row) return { state: seedSkrid(), ok: false }
    return { state: seedSkrid(), ok: true }
  } catch {
    return { state: seedSkrid(), ok: false }
  }
}

export async function loadSkridHistory(): Promise<{ past: SkridState[]; future: SkridState[] }> {
  const [p, f] = await Promise.all([db.kv.get('hist:past'), db.kv.get('hist:future')])
  return {
    past: Array.isArray(p?.value) ? (p.value as SkridState[]) : [],
    future: Array.isArray(f?.value) ? (f.value as SkridState[]) : []
  }
}

export async function saveSkridHistory(past: SkridState[], future: SkridState[]): Promise<void> {
  await db.kv.put({ key: 'hist:past', value: past })
  await db.kv.put({ key: 'hist:future', value: future })
}

export function orderedDocs(docs: SkridDoc[]): SkridDoc[] {
  const out: SkridDoc[] = []
  const walk = (parentId: string | null) => {
    for (const d of docs.filter((x) => (x.parentId ?? null) === parentId)) {
      out.push(d)
      walk(d.id)
    }
  }
  walk(null)
  return out
}

// --- Multi-livres (CDC 4.F) : kv 'books' (métadonnées) + 'currentBook' + 'state' (livre courant) + 'book:<id>' (livres parkés) ---

export interface BookMeta {
  id: string
  title: string
  createdAt: number
}

function seedBlankBook(title: string): SkridState {
  const d = createDoc('Page 1')
  d.content = '<p></p>'
  return { bookTitle: title, docs: [d], currentId: d.id }
}

export async function loadBooks(initialMode: 'doc' | 'roman' = 'roman'): Promise<{ books: BookMeta[]; currentBookId: string | null }> {
  try {
    const row = await db.kv.get('books')
    const cur = await db.kv.get('currentBook')
    if (row && Array.isArray(row.value)) {
      const books = row.value as BookMeta[]
      return { books, currentBookId: (cur?.value as string) ?? books[0]?.id ?? null }
    }
    const st = await db.kv.get('state')
    const id = uid()
    if (st && isState(st.value)) {
      const books: BookMeta[] = [{ id, title: (st.value as SkridState).bookTitle || 'Mon livre', createdAt: Date.now() }]
      await db.kv.put({ key: 'books', value: books })
      await db.kv.put({ key: 'currentBook', value: id })
      return { books, currentBookId: id }
    }
    const initial = seedSkrid(initialMode)
    const books: BookMeta[] = [{ id, title: initial.bookTitle, createdAt: Date.now() }]
    await db.kv.put({ key: 'books', value: books })
    await db.kv.put({ key: 'currentBook', value: id })
    await db.kv.put({ key: 'state', value: initial })
    return { books, currentBookId: id }
  } catch {
    const id = uid()
    return { books: [{ id, title: 'Mon livre', createdAt: Date.now() }], currentBookId: id }
  }
}

export async function saveBooksMeta(books: BookMeta[], currentBookId: string | null): Promise<void> {
  await db.kv.put({ key: 'books', value: books })
  if (currentBookId) await db.kv.put({ key: 'currentBook', value: currentBookId })
}

export async function switchBook(id: string, prevIdArg?: string | null): Promise<SkridState | null> {
  const prevId = prevIdArg !== undefined ? prevIdArg : ((await db.kv.get('currentBook'))?.value as string) ?? null
  const curState = await db.kv.get('state')
  if (prevId && prevId !== id && curState && isState(curState.value)) {
    await db.kv.put({ key: `book:${prevId}`, value: curState.value })
  }
  await db.kv.put({ key: 'currentBook', value: id })
  let row = await db.kv.get(`book:${id}`)
  if (!row && id === prevId) row = curState
  if (row && isState(row.value)) {
    await db.kv.put({ key: 'state', value: row.value })
    return row.value as SkridState
  }
  return null
}

export async function createBook(title: string): Promise<string> {
  const { books, currentBookId } = await loadBooks()
  const id = uid()
  const t = title.trim() || `Livre ${books.length + 1}`
  await db.kv.put({ key: `book:${id}`, value: seedBlankBook(t) })
  await switchBook(id, currentBookId)
  await saveBooksMeta([...books, { id, title: t, createdAt: Date.now() }], id)
  return id
}

export async function renameBook(id: string, title: string): Promise<void> {
  const { books, currentBookId } = await loadBooks()
  const t = title.trim()
  if (!t) return
  await saveBooksMeta(books.map((b) => (b.id === id ? { ...b, title: t } : b)), currentBookId)
  if (id === currentBookId) {
    const st = await db.kv.get('state')
    if (st && isState(st.value)) await db.kv.put({ key: 'state', value: { ...(st.value as SkridState), bookTitle: t } })
  }
}

export function remapDocIds(docs: SkridDoc[]): SkridDoc[] {
  const map = new Map<string, string>()
  for (const d of docs) map.set(d.id, uid())
  return docs.map((d) => ({ ...d, id: map.get(d.id)!, parentId: d.parentId ? map.get(d.parentId) ?? null : d.parentId, updatedAt: Date.now() }))
}

export async function duplicateBook(id: string): Promise<string> {
  const { books, currentBookId } = await loadBooks()
  const src = id === currentBookId ? await db.kv.get('state') : await db.kv.get(`book:${id}`)
  if (!src || !isState(src.value)) return id
  const s = src.value as SkridState
  const nid = uid()
  const copy: SkridState = { ...s, docs: remapDocIds(s.docs), bookTitle: `${s.bookTitle} (copie)` }
  copy.currentId = copy.docs[0]?.id ?? null
  await db.kv.put({ key: `book:${nid}`, value: copy })
  await switchBook(nid, currentBookId)
  await saveBooksMeta([...books, { id: nid, title: copy.bookTitle, createdAt: Date.now() }], nid)
  return nid
}

export async function deleteBook(id: string): Promise<SkridState | null> {
  const { books, currentBookId } = await loadBooks()
  const src = id === currentBookId ? await db.kv.get('state') : await db.kv.get(`book:${id}`)
  const removed = src && isState(src.value) ? (src.value as SkridState) : null
  const rest = books.filter((b) => b.id !== id)
  await db.kv.delete(`book:${id}`)
  if (id === currentBookId) {
    await db.kv.delete('state')
    await db.kv.delete('currentBook')
    if (rest.length) {
      await switchBook(rest[0].id, null)
      await saveBooksMeta(rest, rest[0].id)
    } else {
      await saveBooksMeta([], null)
      await db.kv.put({ key: 'state', value: seedSkrid() })
      const nid = uid()
      await saveBooksMeta([{ id: nid, title: 'Mon livre', createdAt: Date.now() }], nid)
    }
  } else {
    await saveBooksMeta(rest, currentBookId)
  }
  return removed
}

export async function restoreBook(id: string, state: SkridState): Promise<void> {
  const { books, currentBookId } = await loadBooks()
  await db.kv.put({ key: `book:${id}`, value: state })
  if (!books.some((b) => b.id === id)) await saveBooksMeta([...books, { id, title: state.bookTitle || 'Mon livre', createdAt: Date.now() }], currentBookId)
}

// --- Historique de versions par document (CDC 4.D) : kv 'ver:<docId>' (rotation 50) + 'ver:pre:<docId>' (snapshot avant restauration, hors quota) ---

export async function loadVersions(docId: string): Promise<SkridVersion[]> {
  try {
    const row = await db.kv.get(`ver:${docId}`)
    return Array.isArray(row?.value) ? (row.value as SkridVersion[]) : []
  } catch {
    return []
  }
}

export async function saveVersions(docId: string, list: SkridVersion[]): Promise<void> {
  await db.kv.put({ key: `ver:${docId}`, value: list })
}

export async function pushVersion(docId: string, title: string, content: string, label?: string): Promise<SkridVersion[]> {
  const list = pushVersionList(await loadVersions(docId), { at: Date.now(), title, content, label })
  await saveVersions(docId, list)
  return list
}

export async function loadPreRestore(docId: string): Promise<SkridVersion | null> {
  try {
    const row = await db.kv.get(`ver:pre:${docId}`)
    return row && row.value && typeof row.value === 'object' ? (row.value as SkridVersion) : null
  } catch {
    return null
  }
}

export async function savePreRestore(docId: string, v: SkridVersion): Promise<void> {
  await db.kv.put({ key: `ver:pre:${docId}`, value: v })
}
