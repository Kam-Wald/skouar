import { langOf } from './highlight'
import type { KodNode } from './store'

export interface ProjectStats {
  files: number
  dirs: number
  lines: number
  chars: number
  byLang: Record<string, number>
}

export function projectStats(nodes: KodNode[], contentOf: (id: string) => string): ProjectStats {
  const live = nodes.filter((n) => !n.deleted)
  const files = live.filter((n) => n.kind === 'file')
  const byLang: Record<string, number> = {}
  let lines = 0
  let chars = 0
  for (const f of files) {
    const c = contentOf(f.id)
    lines += c ? c.split('\n').length : 0
    chars += c.length
    const lang = langOf(f.name)
    byLang[lang] = (byLang[lang] ?? 0) + 1
  }
  return { files: files.length, dirs: live.filter((n) => n.kind === 'dir').length, lines, chars, byLang }
}
