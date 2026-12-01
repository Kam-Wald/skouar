import { db, normalizeState } from './store'
import { exportFile } from './markdown'
import type { Page } from './types'
import type { MediaRow } from './media'
import type { PageVersion } from './versions'

interface BackupData {
  pages: Page[]
  metadata: { key: string; value: unknown }[]
  versions: PageVersion[]
  media: MediaRow[]
}

const tables = () => ({
  pages: db.table<Page>('pages'),
  metadata: db.table<BackupData['metadata'][number]>('kv'),
  versions: db.table<PageVersion>('versions'),
  media: db.table<BackupData['media'][number]>('media')
})

function encode(view: Uint8Array): string {
  let contents = ''
  for (let offset = 0; offset < view.length; offset += 16384) {
    contents += String.fromCharCode(...view.subarray(offset, offset + 16384))
  }
  return btoa(contents)
}

export async function exportWorkspace(): Promise<void> {
  const t = tables()
  const data = await db.transaction('r', Object.values(t), async () => ({
    pages: await t.pages.toArray(), metadata: await t.metadata.toArray(),
    media: await t.media.toArray(), versions: await t.versions.toArray()
  }))
  const media = data.media.map((row) => ({ id: row.id, type: row.type, bytes: encode(row.bytes), ...(row.preview ? { preview: encode(row.preview) } : {}) }))
  exportFile('karneto-sauvegarde.json', JSON.stringify({ ...data, media, app: 'skouar-karneto', version: 1 }), 'application/json;charset=utf-8')
}

function unique<T extends { id: string }>(rows: T[]): T[] {
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error('Identifiants en double dans la sauvegarde.')
  return rows
}

export function parseWorkspace(text: string): BackupData {
  const parsed = JSON.parse(text)
  if (parsed?.app !== 'skouar-karneto' || parsed.version !== 1 ||
      !Array.isArray(parsed.metadata) || !Array.isArray(parsed.media) || !Array.isArray(parsed.versions)) {
    throw new Error('Format de sauvegarde Karneto incompatible.')
  }
  const pages = normalizeState({ pages: parsed.pages, currentPageId: null }).pages
  const metadata = parsed.metadata.map((row: BackupData['metadata'][number]) => {
    if (!row || typeof row.key !== 'string' || row.key.startsWith('skouar:') || !Object.prototype.hasOwnProperty.call(row, 'value')) throw new Error('Réglages Karneto invalides.')
    if (/hist:(past|future)$/.test(row.key)) {
      if (!Array.isArray(row.value)) throw new Error('Historique Karneto invalide.')
      return { key: row.key, value: row.value.map(normalizeState) }
    }
    if (row.key.startsWith('undo:')) {
      const history = row.value as { past?: Page[]; future?: Page[] }
      if (!Array.isArray(history?.past) || !Array.isArray(history?.future)) throw new Error('Historique de page invalide.')
      return { key: row.key, value: {
        past: history.past.map((page) => normalizeState({ pages: [page], currentPageId: null }).pages[0]),
        future: history.future.map((page) => normalizeState({ pages: [page], currentPageId: null }).pages[0])
      } }
    }
    return row
  })
  if (new Set(metadata.map((row: BackupData['metadata'][number]) => row.key)).size !== metadata.length) throw new Error('Réglages en double.')
  const media = unique<BackupData['media'][number]>(parsed.media.map((row: { id: string; type: string; bytes: string; preview?: string }) => {
    if (!row || typeof row.id !== 'string' || typeof row.type !== 'string' || typeof row.bytes !== 'string' || row.bytes.length > 12_000_000) {
      throw new Error('Pièce jointe invalide.')
    }
    if (row.preview !== undefined && (typeof row.preview !== 'string' || row.preview.length > 12_000_000)) throw new Error('Vignette invalide.')
    const decode = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
    return { id: row.id, bytes: decode(row.bytes), type: row.type, ...(row.preview ? { preview: decode(row.preview) } : {}) }
  }))
  const versions = unique<PageVersion>(parsed.versions.map((row: PageVersion) => {
    if (!row || typeof row.id !== 'string' || typeof row.pageId !== 'string' || !Number.isFinite(row.at)) throw new Error('Version de page invalide.')
    const [page] = normalizeState({ pages: [row.page], currentPageId: null }).pages
    if (page.id !== row.pageId) throw new Error('Version rattachée à une autre page.')
    return { ...row, page }
  }))
  const mediaIds = new Set(media.map((row) => `local:${row.id}`))
  const validateMedia = (page: Page) => {
    const visit = (blocks: Page['blocks']): void => {
      for (const block of blocks) {
        const references = [...block.src ? [block.src] : [], ...block.srcs ?? []]
        if (references.some((ref) => typeof ref !== 'string' || (ref.startsWith('local:') && !mediaIds.has(ref)))) {
          throw new Error('Une pièce jointe référencée manque dans la sauvegarde.')
        }
        if (block.children) visit(block.children)
      }
    }
    visit(page.blocks)
  }
  for (const page of pages) validateMedia(page)
  for (const item of versions) validateMedia(item.page)
  return { pages, metadata, versions, media }
}

export async function restoreWorkspace(data: BackupData): Promise<void> {
  const t = tables()
  await db.transaction('rw', Object.values(t), async () => {
    await t.pages.clear()
    await t.media.clear()
    await t.versions.clear()
    await t.metadata.clear()
    await t.pages.bulkAdd(data.pages)
    await t.media.bulkAdd(data.media)
    await t.versions.bulkAdd(data.versions)
    await t.metadata.bulkAdd(data.metadata)
  })
}
