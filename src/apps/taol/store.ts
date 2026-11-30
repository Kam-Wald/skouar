import { createAppDb, uid, kvOf } from '../../shared/db'
import type { Sheet, Workbook } from './models'
import { recalcWorkbook } from './logic'

export { uid }

export const db = createAppDb('skouar-taol', [{ version: 1, stores: { kv: 'key' } }])
export const kv = kvOf(db)

export const wbKey = (id: string): string => `wb:${id}`
const ORDER_KEY = 'taol:wbOrder'
const ACTIVE_KEY = 'taol:activeWb'
const MIGRATED_KEY = 'taol:migratedV1'
const V1_KEY = 'workbook'

export interface TaolState {
  wbs: Workbook[]
  activeId: string | null
  failed: boolean
}

export function seedSheet(): Sheet {
  return {
    id: uid(),
    name: 'Feuil 1',
    cells: {
      A1: { v: 'Élève' },
      B1: { v: 'Note' },
      A2: { v: 'Ana' },
      B2: { v: 15 },
      A3: { v: 'Tom' },
      B3: { v: 12 },
      A4: { v: 'Moyenne' },
      B4: { f: 'MOYENNE(B2:B3)' }
    }
  }
}

export function seedWorkbook(name = 'Classeur 1'): Workbook {
  const sh = seedSheet()
  return {
    id: uid(),
    name,
    sheets: [sh],
    activeSheetId: sh.id,
    activeCell: 'A1',
    createdAt: Date.now(),
    updatedAt: Date.now()
  }
}

interface V1Workbook {
  sheets: Sheet[]
  activeSheetId: string
  activeCell?: string
}

async function migrateV1(): Promise<void> {
  try {
    const done = await kv.loadKV<string>(MIGRATED_KEY)
    if (done) return
    const v1 = await kv.loadKV<V1Workbook>(V1_KEY)
    if (v1 && Array.isArray(v1.sheets) && v1.sheets.length > 0 && typeof v1.activeSheetId === 'string') {
      const wb: Workbook = {
        id: uid(),
        name: 'Classeur 1',
        sheets: v1.sheets,
        activeSheetId: v1.activeSheetId,
        activeCell: typeof v1.activeCell === 'string' ? v1.activeCell : 'A1',
        createdAt: Date.now(),
        updatedAt: Date.now()
      }
      recalcWorkbook(wb)
      await kv.saveKV(wbKey(wb.id), wb)
      await kv.saveKV(ORDER_KEY, [wb.id])
      await kv.saveKV(ACTIVE_KEY, wb.id)
    }
    await kv.saveKV(MIGRATED_KEY, '1')
  } catch {
    /* migration impossible : on laisse tel quel, loadState fera un seed mémoire */
  }
}

export async function listWorkbooks(): Promise<Workbook[]> {
  const order = ((await kv.loadKV<string[]>(ORDER_KEY)) ?? []).filter((id) => typeof id === 'string')
  const out: Workbook[] = []
  for (const id of order) {
    const wb = await kv.loadKV<Workbook>(wbKey(id))
    if (wb && Array.isArray(wb.sheets) && wb.sheets.length > 0 && typeof wb.id === 'string') out.push(wb)
  }
  return out
}

export async function loadState(): Promise<TaolState> {
  try {
    await migrateV1()
    const wbs = await listWorkbooks()
    for (const w of wbs) recalcWorkbook(w)
    if (wbs.length === 0) {
      const wb = seedWorkbook()
      recalcWorkbook(wb)
      await kv.saveKV(wbKey(wb.id), wb)
      await kv.saveKV(ORDER_KEY, [wb.id])
      await kv.saveKV(ACTIVE_KEY, wb.id)
      return { wbs: [wb], activeId: wb.id, failed: false }
    }
    const activeId = (await kv.loadKV<string>(ACTIVE_KEY)) ?? wbs[0].id
    return { wbs, activeId: wbs.some((w) => w.id === activeId) ? activeId : wbs[0].id, failed: false }
  } catch {
    const wb = seedWorkbook()
    return { wbs: [wb], activeId: wb.id, failed: true }
  }
}

export async function saveWorkbookNow(wb: Workbook): Promise<void> {
  await kv.saveKV(wbKey(wb.id), { ...wb, updatedAt: Date.now() })
}

export async function saveOrder(ids: string[]): Promise<void> {
  await kv.saveKV(ORDER_KEY, ids)
}

export async function setActiveWb(id: string): Promise<void> {
  await kv.saveKV(ACTIVE_KEY, id)
}

export async function createWorkbook(name: string): Promise<Workbook> {
  const wb = seedWorkbook(name.trim() || 'Nouveau classeur')
  wb.sheets[0].cells = {}
  await kv.saveKV(wbKey(wb.id), wb)
  const order = ((await kv.loadKV<string[]>(ORDER_KEY)) ?? []).concat(wb.id)
  await kv.saveKV(ORDER_KEY, order)
  return wb
}

export async function deleteWorkbook(id: string): Promise<void> {
  await db.table('kv').delete(wbKey(id))
  const order = ((await kv.loadKV<string[]>(ORDER_KEY)) ?? []).filter((x) => x !== id)
  await kv.saveKV(ORDER_KEY, order)
  const active = await kv.loadKV<string>(ACTIVE_KEY)
  if (active === id) await kv.saveKV(ACTIVE_KEY, order[0] ?? '')
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
export function saveWorkbookDebounced(wb: Workbook): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    void kv
      .saveKV(wbKey(wb.id), { ...wb, updatedAt: Date.now() })
      .catch(() => {
        /* stockage indisponible : l'état reste en mémoire */
      })
  }, 400)
}

export async function renameWorkbook(id: string, name: string): Promise<void> {
  const wb = await kv.loadKV<Workbook>(wbKey(id))
  if (wb) await kv.saveKV(wbKey(id), { ...wb, name: name.trim() || wb.name, updatedAt: Date.now() })
}

export async function duplicateWorkbook(id: string): Promise<Workbook | null> {
  const wb = await kv.loadKV<Workbook>(wbKey(id))
  if (!wb) return null
  const copy: Workbook = JSON.parse(JSON.stringify(wb)) as Workbook
  copy.id = uid()
  copy.name = `${wb.name} — copie`
  copy.createdAt = Date.now()
  copy.updatedAt = Date.now()
  await kv.saveKV(wbKey(copy.id), copy)
  const order = ((await kv.loadKV<string[]>(ORDER_KEY)) ?? []).concat(copy.id)
  await kv.saveKV(ORDER_KEY, order)
  return copy
}

export async function importWorkbook(wb: Workbook): Promise<Workbook> {
  const order = ((await kv.loadKV<string[]>(ORDER_KEY)) ?? []).concat(wb.id)
  await kv.saveKV(wbKey(wb.id), wb)
  await kv.saveKV(ORDER_KEY, order)
  return wb
}

const versionsKey = (wbId: string): string => `taol:versions:${wbId}`
const preRestoreKey = (wbId: string): string => `taol:preRestore:${wbId}`

export interface StoredVersion {
  at: number
  label: string
  wb: Workbook
}

export async function listVersions(wbId: string): Promise<StoredVersion[]> {
  const v = (await kv.loadKV<StoredVersion[]>(versionsKey(wbId))) ?? []
  return Array.isArray(v) ? v : []
}

export async function pushVersion(wbId: string, wb: Workbook, label = 'modification'): Promise<void> {
  const cur = await listVersions(wbId)
  const next = [...cur, { at: Date.now(), label, wb: JSON.parse(JSON.stringify(wb)) as Workbook }].slice(-50)
  await kv.saveKV(versionsKey(wbId), next)
}

export async function savePreRestore(wbId: string, wb: Workbook): Promise<void> {
  await kv.saveKV(preRestoreKey(wbId), { at: Date.now(), label: 'avant restauration', wb: JSON.parse(JSON.stringify(wb)) as Workbook })
}

export async function loadPreRestore(wbId: string): Promise<StoredVersion | null> {
  const v = await kv.loadKV<StoredVersion>(preRestoreKey(wbId))
  return v && v.wb ? v : null
}
