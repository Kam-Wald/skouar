import type { SearchAdapter } from './types'

const EXCERPT_LEN = 220

function excerptOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > EXCERPT_LEN ? `${flat.slice(0, EXCERPT_LEN)}…` : flat
}

export const karnetoAdapter: SearchAdapter = {
  appId: 'karneto',
  label: 'Karneto',
  signature: async () => {
    const { db } = await import('../../apps/blocs/store')
    const t = db.table<{ id: string; updatedAt: number; deletedAt?: number | null }, string>('pages')
    const all = await t.toArray()
    const live = all.filter((p) => !p.deletedAt)
    const max = live.reduce((m, p) => Math.max(m, p.updatedAt ?? 0), 0)
    return `karneto:${live.length}:${max}`
  },
  collect: async () => {
    const { db } = await import('../../apps/blocs/store')
    const all = await db.table<{ id: string; title: string; tags?: string[]; blocks?: { text?: string }[]; updatedAt: number; deletedAt?: number | null }, string>('pages').toArray()
    return all
      .filter((p) => !p.deletedAt)
      .map((p) => ({
        id: `karneto:${p.id}`,
        title: p.title || '(sans titre)',
        tags: (p.tags ?? []).join(' '),
        excerpt: excerptOf((p.blocks ?? []).map((b) => b.text ?? '').join(' ')),
        route: `/app/karneto?page=${encodeURIComponent(p.id)}`,
        updatedAt: p.updatedAt ?? 0
      }))
  }
}

export const margeAdapter: SearchAdapter = {
  appId: 'marge',
  label: 'Marge',
  signature: async () => {
    const { db } = await import('../../apps/marge/store')
    const all = await db.table<{ id: string; updatedAt: number }, string>('docs').toArray()
    const max = all.reduce((m, d) => Math.max(m, d.updatedAt ?? 0), 0)
    return `marge:${all.length}:${max}`
  },
  collect: async () => {
    const { db } = await import('../../apps/marge/store')
    const all = await db.table<{ id: string; title: string; pages: number; updatedAt: number }, string>('docs').toArray()
    return all.map((d) => ({
      id: `marge:${d.id}`,
      title: d.title,
      tags: '',
      excerpt: `${d.pages} page${d.pages > 1 ? 's' : ''}`,
      route: `/app/marge?doc=${encodeURIComponent(d.id)}`,
      updatedAt: d.updatedAt ?? 0
    }))
  }
}

export const ADAPTERS: SearchAdapter[] = [karnetoAdapter, margeAdapter]
