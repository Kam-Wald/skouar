import { createAppDb, kvOf, uid } from '../../shared/db'
import { defaultCatStyle } from './catStyle'

export const db = createAppDb('skouar-fichorama', [
  { version: 1, stores: { kv: 'id', categories: 'id', sheets: 'id' } }
])

export const kv = kvOf(db)

export type FieldType = 'texte' | 'texte-long' | 'nombre' | 'date' | 'liste' | 'case'

export interface FieldDef {
  id: string
  label: string
  type: FieldType
  options?: string[]
  required?: boolean
}

export interface Category {
  id: string
  name: string
  icon: string
  color: string
  fields: FieldDef[]
  removedFields: FieldDef[]
  createdAt: number
  /** libellés du statut « à faire » (ex. « À voir ») / « fait » (ex. « Vu ») */
  todoLabel?: string
  doneLabel?: string
}

export type SheetValues = Record<string, unknown>

export interface NoteEntry {
  value: number
  date: number
}

export type SheetStatus = 'todo' | 'done'

export interface Sheet {
  id: string
  categoryId: string
  title: string
  note: number
  notes: NoteEntry[]
  fav: boolean
  comment: string
  image: Blob | null
  values: SheetValues
  createdAt: number
  updatedAt: number
  /** « à faire » (à voir/lire/tester…) ou « fait » — absent = fait (rétrocompatibilité) */
  status?: SheetStatus
}

interface CategorySeed {
  icon: string
  name: string
  fields: { label: string; type: FieldType; options?: string[] }[]
  todoLabel?: string
  doneLabel?: string
}

const GENRES = ['Action', 'Aventure', 'Comédie', 'Drame', 'Fantastique', 'Horreur', 'Romance', 'Science-fiction', 'Thriller', 'Documentaire']
const PLATS = ['Entrée', 'Plat', 'Dessert', 'Apéro', 'Boisson', 'Autre']
const DIFF = ['Facile', 'Moyen', 'Difficile']
const AMBIANCES = ['Chic', 'Convivial', 'Bruyant', 'Intime', 'Branché', 'Familial']
const ARTS = ['Peinture', 'Sculpture', 'Photo', 'Installation', 'Art contemporain', 'Autre']
const PLATEFORMES = ['PC', 'PlayStation', 'Xbox', 'Switch', 'Mobile', 'Autre']

export const DEFAULT_CATEGORY_SEEDS: CategorySeed[] = [
  { name: 'Films', icon: 'film', todoLabel: 'À voir', doneLabel: 'Vu', fields: [{ label: 'Réalisateur', type: 'texte' }, { label: 'Année', type: 'nombre' }, { label: 'Genre', type: 'liste', options: GENRES }, { label: 'Durée (min)', type: 'nombre' }] },
  { name: 'Livres', icon: 'book', todoLabel: 'À lire', doneLabel: 'Lu', fields: [{ label: 'Auteur', type: 'texte' }, { label: 'Année', type: 'nombre' }, { label: 'Genre', type: 'liste', options: GENRES }, { label: 'Lu le', type: 'date' }] },
  { name: 'Albums', icon: 'music', todoLabel: 'À écouter', doneLabel: 'Écouté', fields: [{ label: 'Artiste', type: 'texte' }, { label: 'Année', type: 'nombre' }, { label: 'Genre', type: 'liste', options: ['Rock', 'Pop', 'Jazz', 'Électro', 'Hip-hop', 'Classique', 'Autre'] }] },
  { name: 'Mangas/BD', icon: 'book', todoLabel: 'À lire', doneLabel: 'Lu', fields: [{ label: 'Auteur', type: 'texte' }, { label: 'Tome', type: 'nombre' }, { label: 'Année', type: 'nombre' }] },
  { name: 'Jeux vidéo', icon: 'gamepad', todoLabel: 'À jouer', doneLabel: 'Joué', fields: [{ label: 'Studio', type: 'texte' }, { label: 'Plateforme', type: 'liste', options: PLATEFORMES }, { label: 'Année', type: 'nombre' }] },
  { name: 'Restaurants', icon: 'utensils', todoLabel: 'À tester', doneLabel: 'Testé', fields: [{ label: 'Adresse', type: 'texte' }, { label: 'Prix moyen (€)', type: 'nombre' }, { label: 'Spécialités', type: 'liste', options: [] }] },
  { name: 'Bars', icon: 'cup', todoLabel: 'À tester', doneLabel: 'Testé', fields: [{ label: 'Adresse', type: 'texte' }, { label: 'Ambiance', type: 'liste', options: AMBIANCES }] },
  { name: 'Musées/Expos', icon: 'landmark', todoLabel: 'À visiter', doneLabel: 'Visité', fields: [{ label: 'Ville', type: 'texte' }, { label: 'Date de visite', type: 'date' }, { label: "Type d'art", type: 'liste', options: ARTS }] },
  { name: 'Recettes', icon: 'cake', todoLabel: 'À tester', doneLabel: 'Testée', fields: [{ label: 'Type de plat', type: 'liste', options: PLATS }, { label: 'Difficulté', type: 'liste', options: DIFF }, { label: 'Temps (min)', type: 'nombre' }] }
]

export async function seedDefaultCategories(): Promise<void> {
  if (await kv.loadKV('seeded')) return
  const count = await db.table<Category, string>('categories').count()
  if (count > 0) {
    await kv.saveKV('seeded', true)
    return
  }
  const now = Date.now()
  const rows: Category[] = DEFAULT_CATEGORY_SEEDS.map((c, i) => {
    const id = uid()
    const style = defaultCatStyle(id)
    return {
      id,
      name: c.name,
      icon: c.icon,
      color: style.color,
      todoLabel: c.todoLabel,
      doneLabel: c.doneLabel,
      fields: c.fields.map((f) => ({ id: uid(), label: f.label, type: f.type, options: f.options ? [...f.options] : undefined })),
      removedFields: [],
      createdAt: now + i
    }
  })
  await db.table<Category, string>('categories').bulkPut(rows)
  await kv.saveKV('seeded', true)
}

export async function repairMuseumIcon(): Promise<void> {
  const marker = 'museum-icon-repaired'
  const table = db.table<Category, string>('categories')
  await db.transaction('rw', table, db.table('kv'), async () => {
    if (await kv.loadKV<boolean>(marker)) return
    await table.filter((category) => category.name === 'Musées/Expos' && category.icon === 'plane' &&
      category.fields?.some((field) => field.label === "Type d'art" && field.type === 'liste'))
      .modify({ icon: 'landmark' })
    await kv.saveKV(marker, true)
  })
}

export async function listCategories(): Promise<Category[]> {
  const all = await db.table<Category, string>('categories').toArray()
  return all.sort((a, b) => a.createdAt - b.createdAt)
}

export async function listSheets(): Promise<Sheet[]> {
  return db.table<Sheet, string>('sheets').toArray()
}

export function sheetAvgNote(s: Sheet): number {
  return s.note
}

export function categoryStats(sheets: Sheet[], categoryId: string): { count: number; avg: number | null; todo: number } {
  const inCat = sheets.filter((s) => s.categoryId === categoryId)
  const count = inCat.length
  const done = inCat.filter((s) => (s.status ?? 'done') === 'done')
  const avg = done.length === 0 ? null : done.reduce((a, s) => a + s.note, 0) / done.length
  return { count, avg, todo: count - done.length }
}

export function dbName(): string {
  return db.name
}
