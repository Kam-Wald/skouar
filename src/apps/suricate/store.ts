import Dexie, { type Table } from 'dexie'
import { createAppDb, kvOf, registerDb, uid } from '../../shared/db'
import { DEFAULT_ALERTS } from './logic'

export { uid }

export interface SrCustomKind {
  name: string
  unit?: string
  ref?: number
  alertPct?: number
}

export interface SrAnimal {
  id: string
  name: string
  photo?: string
  species: string
  breed?: string
  birth?: string
  refWeight?: number
  summary?: string
  alertConfig?: { suddenLossPct?: number; cumulativeLossPct?: number }
  customKinds?: SrCustomKind[]
  createdAt: number
}

export interface SrMeasure {
  id: string
  animalId: string
  at: number
  kind: string
  value: number
  note?: string
}

export interface SrCheckItem {
  id: string
  animalId: string | null
  label: string
  critical?: boolean
  order: number
}

export interface SrCheck {
  id: string
  animalId: string | null
  day: string
  template: 'general' | 'animal' | 'mix'
  results: Record<string, boolean>
}

export interface SrJournal {
  id: string
  animalId: string
  at: number
  text: string
}

export type MedKind = 'visite' | 'vaccin' | 'traitement' | 'mesure'

export interface SrMedEvent {
  id: string
  animalId: string
  at: number
  kind: MedKind
  motive?: string
  clinic?: string
  result?: string
  prescription?: string
  weightMeasured?: number
  nextAppt?: number
}

export interface SrTreatment {
  id: string
  animalId: string
  name: string
  start: number
  end?: number
  active: boolean
  dosage?: string
  notes?: string
}

export type EveryKind = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface SrSchedule {
  id: string
  animalId: string
  label: string
  every: EveryKind
  nextAt: number
  kind: string
}

export interface SrAlert {
  id: string
  scope: 'global'
  signal: string
  delay: string
  meaning: string
}

export interface SrFood {
  id: string
  animalId: string
  food: string
  forWhom?: string
  quantity?: string
  effect?: string
  notes?: string
  at: number
}

export type Severity = 'interdit' | 'précaution' | 'ok'

export interface SrFoodRule {
  id: string
  text: string
  severity: Severity
}

export type ContactUsage = 'urgence' | 'routine'

export interface SrContact {
  id: string
  name: string
  usage: ContactUsage
  address?: string
  phone?: string
  hours?: string
  notes?: string
  priority: number
}

export type GardeSection = 'matin' | 'soir' | 'jour'

export interface SrGardeItem {
  id: string
  section: GardeSection
  text: string
  order: number
  animalId?: string
}

export interface SrReminder {
  id: string
  at: number
  message: string
  animalId?: string
}

export type FileKind = 'pdf' | 'image'

export interface SrFile {
  id: string
  animalId: string
  medEventId?: string
  name: string
  kind: FileKind
  data: string
  at: number
}

export const TABLES = [
  'animals',
  'measures',
  'checkItems',
  'checks',
  'journals',
  'medEvents',
  'treatments',
  'schedules',
  'alerts',
  'foods',
  'foodRules',
  'contacts',
  'gardeItems',
  'reminders',
  'files'
] as const

export type TableName = (typeof TABLES)[number]

const SCHEMA_V1: Record<TableName | 'kv', string> = {
  animals: 'id, name, species, createdAt',
  measures: 'id, animalId, at, kind',
  checkItems: 'id, animalId, label, order',
  checks: 'id, animalId, day, template',
  journals: 'id, animalId, at',
  medEvents: 'id, animalId, at, kind',
  treatments: 'id, animalId, active',
  schedules: 'id, animalId, nextAt',
  alerts: 'id, scope',
  foods: 'id, animalId, at',
  foodRules: 'id',
  contacts: 'id, usage, priority',
  gardeItems: 'id, section, order',
  reminders: 'id, at',
  files: 'id, animalId, medEventId, at',
  kv: 'id'
}

class SuricateDb extends Dexie {
  animals!: Table<SrAnimal, string>
  measures!: Table<SrMeasure, string>
  checkItems!: Table<SrCheckItem, string>
  checks!: Table<SrCheck, string>
  journals!: Table<SrJournal, string>
  medEvents!: Table<SrMedEvent, string>
  treatments!: Table<SrTreatment, string>
  schedules!: Table<SrSchedule, string>
  alerts!: Table<SrAlert, string>
  foods!: Table<SrFood, string>
  foodRules!: Table<SrFoodRule, string>
  contacts!: Table<SrContact, string>
  gardeItems!: Table<SrGardeItem, string>
  reminders!: Table<SrReminder, string>
  files!: Table<SrFile, string>
  kv!: Table<{ id: string; value: unknown }, string>

  constructor() {
    super('skouar-suricate')
    this.version(1).stores(SCHEMA_V1)
    this.version(2).stores({ reminders: 'id, at, animalId' })
    registerDb(this)
  }
}

export const db = new SuricateDb()
export const kv = kvOf(db)

export const t = <T>(name: TableName): Table<T, string> => db.table(name) as unknown as Table<T, string>

export async function listAll<T>(name: TableName): Promise<T[]> {
  return (await t<T>(name).toArray()) as T[]
}

export async function put<T extends { id: string }>(name: TableName, row: T): Promise<void> {
  await t<T>(name).put(row)
}

export async function del(name: TableName, id: string): Promise<void> {
  await t(name).delete(id)
}

export async function toggleCheckRow(existing: SrCheck | undefined, animalId: string | null, day: string, itemId: string, val: boolean): Promise<SrCheck> {
  const results = { ...(existing?.results ?? {}), [itemId]: val }
  const row: SrCheck = existing ? { ...existing, results } : { id: uid(), animalId, day, template: 'mix', results }
  await put<SrCheck>('checks', row)
  return row
}

export async function clearAll(): Promise<void> {
  for (const n of TABLES) await t(n).clear()
  await db.kv.clear()
}

export const SEED_CHECK_ITEMS: { label: string; critical?: boolean }[] = [
  { label: 'Appétit normal', critical: true },
  { label: 'Transit normal (crottes)', critical: true },
  { label: 'Énergie / jeu normal', critical: true },
  { label: 'Eau bue normalement' },
  { label: 'Yeux propres, pas de larmoiement' },
  { label: 'Coat / poil en bon état' }
]

export async function seedIfEmpty(): Promise<void> {
  const done = await kv.loadKV<boolean>('seeded')
  if (done) return
  const alerts = await listAll<SrAlert>('alerts')
  if (!alerts.length) {
    for (const a of DEFAULT_ALERTS) await put<SrAlert>('alerts', { id: uid(), scope: 'global', ...a })
  }
  const items = await listAll<SrCheckItem>('checkItems')
  if (!items.length) {
    for (const [i, c] of SEED_CHECK_ITEMS.entries()) await put<SrCheckItem>('checkItems', { id: uid(), animalId: null, label: c.label, critical: c.critical, order: i })
  }
  await kv.saveKV('seeded', true)
}

export interface SrExport {
  app: 'skouar-suricate'
  version: 1
  at: number
  tables: Record<TableName, unknown[]>
}

export async function exportAll(): Promise<SrExport> {
  const tables = {} as Record<TableName, unknown[]>
  for (const n of TABLES) tables[n] = await listAll(n)
  return { app: 'skouar-suricate', version: 1, at: Date.now(), tables }
}

export async function importAll(data: SrExport): Promise<void> {
  for (const n of TABLES) await t(n).clear()
  for (const n of TABLES) {
    const rows = data.tables[n] ?? []
    if (rows.length) await t(n).bulkPut(rows as never[])
  }
}

export function parseSuricateExport(text: string): SrExport {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    throw new Error('Fichier invalide : JSON illisible')
  }
  const e = v as Partial<SrExport>
  if (!e || e.app !== 'skouar-suricate') throw new Error("Fichier invalide : ce n'est pas une sauvegarde Suricate (app manquant)")
  if (!e.tables || typeof e.tables !== 'object') throw new Error('Fichier invalide : tables manquantes')
  for (const n of TABLES) {
    if (!Array.isArray(e.tables[n])) throw new Error(`Fichier invalide : table « ${n} » absente ou invalide`)
  }
  return { app: 'skouar-suricate', version: 1, at: typeof e.at === 'number' ? e.at : Date.now(), tables: e.tables as Record<TableName, unknown[]> }
}

const ANIMAL_TABLES: TableName[] = ['measures', 'checkItems', 'checks', 'journals', 'medEvents', 'treatments', 'schedules', 'foods', 'reminders', 'files']

export async function deleteAnimalCascade(id: string): Promise<void> {
  await del('animals', id)
  for (const n of ANIMAL_TABLES) {
    const rows = await t<{ id: string; animalId?: string | null }>(n).where('animalId').equals(id).toArray()
    for (const r of rows) await t(n).delete(r.id)
  }
}

export async function restoreAnimalCascade(animal: SrAnimal, rows: Partial<Record<TableName, { id: string }[]>>): Promise<void> {
  await put('animals', animal)
  for (const n of ANIMAL_TABLES) {
    const list = rows[n] ?? []
    for (const r of list) await t(n).put(r as never)
  }
}

export async function animalRowsSnapshot(id: string): Promise<Partial<Record<TableName, { id: string }[]>>> {
  const out: Partial<Record<TableName, { id: string }[]>> = {}
  for (const n of ANIMAL_TABLES) out[n] = await t<{ id: string; animalId?: string | null }>(n).where('animalId').equals(id).toArray()
  return out
}
