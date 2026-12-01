import Dexie from 'dexie'
import { createAppDb, uid } from '../../shared/db'
import type { Block, BlocsState, Page } from './types'

const LEGACY_KEY = 'skouar:blocs:v1'
const SOURCE_DB = 'skouar'
const MIGRATED = 'migration:v1'
const CURRENT = 'currentPageId'

export const db = createAppDb('skouar-karneto', [
  { version: 1, stores: { pages: 'id, parentId, updatedAt', kv: 'key' } }
])
const pages = db.table<Page, string>('pages')
const meta = db.table<{ key: string; value: unknown }, string>('kv')

export interface LegacyWorkspace {
  state: BlocsState
  past: BlocsState[]
  future: BlocsState[]
}

export function newBlock(): Block {
  return { id: uid(), type: 'paragraph', text: '' }
}

export function newPage(): Page {
  return { id: uid(), title: 'Sans titre', blocks: [newBlock()], parentId: null, updatedAt: Date.now() }
}

function normalizeState(raw: unknown): BlocsState {
  const state = raw as BlocsState
  if (!state || !Array.isArray(state.pages)) throw new Error('Espace Karneto illisible')
  const ids = new Set<string>()
  const blocksValid = (items: unknown): boolean => Array.isArray(items) && items.every((b) =>
    b && typeof b.id === 'string' && typeof b.type === 'string' && typeof b.text === 'string' &&
    (b.children === undefined || blocksValid(b.children)))
  const normalized = state.pages.map((page) => {
    if (!page || typeof page.id !== 'string' || ids.has(page.id) || typeof page.title !== 'string' || !blocksValid(page.blocks)) {
      throw new Error('Page Karneto illisible ou identifiant en double')
    }
    ids.add(page.id)
    const cover: unknown = page.cover
    if (typeof cover !== 'string') return page
    const kind = /^(https?:|\/\/)/i.test(cover) ? 'url' : cover.startsWith('data:') ? 'file' : 'color'
    return { ...page, cover: { kind, value: cover } } as Page
  })
  return { ...state, pages: normalized }
}

export async function readLegacy(): Promise<LegacyWorkspace | null> {
  const legacy = new Dexie(SOURCE_DB)
  const entries = new Map<string, unknown>()
  if (await Dexie.exists(SOURCE_DB)) {
    try {
      await legacy.open()
      for (const key of ['blocs', 'hist:past', 'hist:future']) {
        const row = await legacy.table('kv').get(key) as { value: unknown } | undefined
        if (row) entries.set(key, row.value)
      }
    } finally {
      legacy.close()
    }
  }
  const raw = entries.has('blocs') ? entries.get('blocs') : localStorage.getItem(LEGACY_KEY)
  if (raw === null) return null
  const history = (key: string): BlocsState[] => {
    if (!entries.has(key)) return []
    const value = entries.get(key)
    if (!Array.isArray(value)) throw new Error('Historique Karneto illisible')
    return value.map(normalizeState)
  }
  return {
    state: normalizeState(entries.has('blocs') ? raw : JSON.parse(raw as string)),
    past: history('hist:past'),
    future: history('hist:future')
  }
}

async function signatureOf(source: LegacyWorkspace): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(source))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function openWorkspace(): Promise<{
  pages: Page[]
  currentId: string | null
  recovery: LegacyWorkspace | null
}> {
  const stored = await db.transaction('r', pages, meta, async () => ({
    pages: await pages.toArray(),
    currentId: (await meta.get(CURRENT))?.value as string | undefined,
    migrated: (await meta.get(MIGRATED))?.value
  }))
  const source = await readLegacy()
  const recovery = source && stored.migrated !== await signatureOf(source) ? source : null
  return { pages: stored.pages, currentId: stored.currentId ?? null, recovery }
}

export async function migrateLegacy(source: LegacyWorkspace, append = false): Promise<void> {
  const signature = await signatureOf(source)
  await db.transaction('rw', pages, meta, async () => {
    if ((await meta.get(MIGRATED))?.value === signature) return
    const existing = await pages.count()
    if (existing && !append) throw new Error('Karneto contient déjà des pages. La copie historique est conservée.')
    const duplicates = await pages.bulkGet(source.state.pages.map((page) => page.id))
    if (duplicates.some(Boolean)) throw new Error('Certaines pages portent les mêmes identifiants. La copie historique est conservée.')
    await pages.bulkAdd(source.state.pages)
    await meta.bulkPut([
      ...(existing ? [
        { key: `legacy:${signature}:hist:past`, value: source.past },
        { key: `legacy:${signature}:hist:future`, value: source.future }
      ] : [
        { key: CURRENT, value: source.state.currentPageId },
        { key: 'hist:past', value: source.past },
        { key: 'hist:future', value: source.future }
      ]),
      { key: MIGRATED, value: signature }
    ])
  })
}

export async function savePage(page: Page): Promise<void> {
  await pages.put(page)
}

export async function selectPage(id: string): Promise<void> {
  await meta.put({ key: CURRENT, value: id })
}
