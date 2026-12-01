import { uid } from '../../shared/db'
import { db } from './store'
import type { Page } from './types'

export interface PageVersion {
  id: string
  pageId: string
  at: number
  recovery?: boolean
  page: Page
}

const pages = db.table<Page, string>('pages')
const versions = db.table<PageVersion, string>('versions')
const metadata = db.table<{ key: string; value: unknown }, string>('kv')

interface PageHistory { past: Page[]; future: Page[] }

async function historyOf(pageId: string): Promise<PageHistory> {
  const local = (await metadata.get(`undo:${pageId}`))?.value as PageHistory | undefined
  if (local) return local
  const get = async (side: string): Promise<Page[]> => {
    const states = (await metadata.get(`hist:${side}`))?.value
    return Array.isArray(states) ? states.flatMap((state) => {
      const match = state?.pages?.find((page: Page) => page.id === pageId)
      return match ? [match] : []
    }).slice(-40) : []
  }
  return { past: await get('past'), future: await get('future') }
}

export async function stepHistory(pageId: string, direction: 'undo' | 'redo'): Promise<Page | undefined> {
  return db.transaction('rw', pages, metadata, async () => {
    const current = await pages.get(pageId)
    if (!current) return undefined
    const history = await historyOf(pageId)
    const source = direction === 'undo' ? 'past' : 'future'
    const dest = direction === 'undo' ? 'future' : 'past'
    const state = history[source].pop()
    if (!state) return undefined
    history[dest].push(current)
    const page = { ...state, updatedAt: Date.now() }
    await pages.put(page)
    await metadata.put({ key: `undo:${pageId}`, value: history })
    return page
  })
}

export async function listVersions(pageId: string): Promise<PageVersion[]> {
  const rows = await versions.where('pageId').equals(pageId).toArray()
  return rows.sort((a, b) => b.at - a.at)
}

export async function saveWithVersion(page: Page, archive: boolean): Promise<void> {
  await db.transaction('rw', pages, versions, metadata, async () => {
    const previous = await pages.get(page.id)
    if (previous && JSON.stringify(previous) !== JSON.stringify(page)) {
      const history = await historyOf(page.id)
      await metadata.put({ key: `undo:${page.id}`, value: { past: [...history.past, previous].slice(-40), future: [] } })
      if (archive) {
        await versions.add({ id: uid(), pageId: page.id, at: Date.now(), page: previous })
        const saved = (await listVersions(page.id)).filter((version) => !version.recovery)
        await versions.bulkDelete(saved.slice(50).map((version) => version.id))
      }
    }
    await pages.put(page)
  })
}

export async function restoreVersion(version: PageVersion): Promise<Page> {
  const page = { ...version.page, updatedAt: Date.now() }
  await db.transaction('rw', pages, versions, async () => {
    const current = await pages.get(page.id)
    if (!current) throw new Error('Cette page n’existe plus.')
    await versions.add({ id: uid(), pageId: page.id, at: Date.now(), page: current, recovery: true })
    await pages.put(page)
  })
  return page
}
