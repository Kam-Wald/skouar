import { ADAPTERS } from './adapters'
import type { SearchAdapter, SearchDoc, SearchOutcome, SearchHit } from './types'

type MiniSearchResult = { id: string; score: number } & Partial<SearchDoc>
type MiniSearchLike = {
  addAll: (docs: SearchDoc[]) => void
  search: (q: string, opts?: Record<string, unknown>) => MiniSearchResult[]
}
type MiniSearchCtor = new (opts: Record<string, unknown>) => MiniSearchLike

const stripDiacritics = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

export const processTerm = (term: string): string => stripDiacritics(term).toLowerCase()

let ctorPromise: Promise<MiniSearchCtor> | null = null
const loadMiniSearch = (): Promise<MiniSearchCtor> => {
  if (!ctorPromise) ctorPromise = import('minisearch').then((m) => m.default as unknown as MiniSearchCtor)
  return ctorPromise
}

let index: MiniSearchLike | null = null
let indexSignature = ''
let building: Promise<void> | null = null

async function collectAll(): Promise<{ docs: SearchDoc[]; unavailable: string[]; signature: string }> {
  const docs: SearchDoc[] = []
  const unavailable: string[] = []
  const sigParts: string[] = []
  await Promise.all(
    ADAPTERS.map(async (a: SearchAdapter) => {
      try {
        sigParts.push(await a.signature())
        const items = await a.collect()
        for (const it of items) docs.push({ ...it, appId: a.appId, appLabel: a.label })
      } catch {
        unavailable.push(a.label)
      }
    })
  )
  return { docs, unavailable, signature: sigParts.sort().join('|') }
}

/** Reconstruit l'index si les données ont changé (ajout, modif, suppression, restauration). */
export async function ensureIndex(): Promise<{ rebuilt: boolean; unavailable: string[] }> {
  if (building) await building
  const { docs, unavailable, signature } = await collectAll()
  if (index && signature === indexSignature) return { rebuilt: false, unavailable }
  building = (async () => {
    const Ctor = await loadMiniSearch()
    const next = new Ctor({
      fields: ['title', 'tags', 'excerpt'],
      storeFields: ['appId', 'appLabel', 'title', 'route', 'excerpt', 'updatedAt'],
      weights: { title: 5, tags: 3, excerpt: 1 },
      prefix: true,
      fuzzy: 0.15,
      processTerm
    })
    next.addAll(docs)
    index = next
    indexSignature = signature
  })()
  await building
  building = null
  return { rebuilt: true, unavailable }
}

export async function searchGlobal(query: string, limit = 30): Promise<SearchOutcome> {
  const { rebuilt, unavailable } = await ensureIndex()
  const q = query.trim()
  if (!q || !index) return { hits: [], unavailable, rebuilt }
  const raw = index.search(q, { boost: { title: 2 } })
  const hits: SearchHit[] = raw.slice(0, limit).map((r) => ({ doc: { id: r.id, appId: r.appId ?? '', appLabel: r.appLabel ?? '', title: r.title ?? '', tags: '', excerpt: r.excerpt ?? '', route: r.route ?? '', updatedAt: r.updatedAt ?? 0 }, score: r.score }))
  return { hits, unavailable, rebuilt }
}

/** Test : force la reconstruction au prochain appel. */
export function invalidateSearchIndex(): void {
  index = null
  indexSignature = ''
}
