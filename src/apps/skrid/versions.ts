import { stripHtml } from './extra'

export interface SkridVersion {
  at: number
  title: string
  content: string
  label?: string
}

export const VER_MAX = 50
export const PRE_RESTORE_LABEL = 'avant restauration'

export function pushVersion(list: SkridVersion[], v: SkridVersion, max = VER_MAX): SkridVersion[] {
  const out = [...list, v]
  return out.length > max ? out.slice(out.length - max) : out
}

const wordsOf = (html: string): string[] => stripHtml(html).split(/\s+/).filter(Boolean)

export interface WordDiff {
  added: string[]
  removed: string[]
  addedCount: number
  removedCount: number
}

export function diffWords(aHtml: string, bHtml: string): WordDiff {
  const wa = wordsOf(aHtml)
  const wb = wordsOf(bHtml)
  const countB = new Map<string, number>()
  for (const w of wb) countB.set(w, (countB.get(w) ?? 0) + 1)
  const used = new Map<string, number>()
  const removed: string[] = []
  for (const w of wa) {
    const u = used.get(w) ?? 0
    if ((countB.get(w) ?? 0) > u) used.set(w, u + 1)
    else removed.push(w)
  }
  const countA = new Map<string, number>()
  for (const w of wa) countA.set(w, (countA.get(w) ?? 0) + 1)
  const usedA = new Map<string, number>()
  const added: string[] = []
  for (const w of wb) {
    const u = usedA.get(w) ?? 0
    if ((countA.get(w) ?? 0) > u) usedA.set(w, u + 1)
    else added.push(w)
  }
  return { added, removed, addedCount: added.length, removedCount: removed.length }
}

export type DiffToken = { t: string; kind: 'same' | 'add' | 'del' }

const MAX_DIFF_WORDS = 6000

export function diffTokens(aHtml: string, bHtml: string): DiffToken[] {
  const wa = wordsOf(aHtml)
  const wb = wordsOf(bHtml)
  if (wa.length * wb.length > MAX_DIFF_WORDS * MAX_DIFF_WORDS / 4 || wa.length > MAX_DIFF_WORDS || wb.length > MAX_DIFF_WORDS) {
    const d = diffWords(aHtml, bHtml)
    return [...d.removed.map((t) => ({ t, kind: 'del' as const })), ...d.added.map((t) => ({ t, kind: 'add' as const }))]
  }
  const n = wa.length
  const m = wb.length
  const dp: Uint32Array = new Uint32Array((n + 1) * (m + 1))
  const at = (i: number, j: number): number => dp[i * (m + 1) + j]
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] = wa[i] === wb[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
    }
  }
  const out: DiffToken[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (wa[i] === wb[j]) {
      out.push({ t: wa[i], kind: 'same' })
      i++
      j++
    } else if (at(i + 1, j) >= at(i, j + 1)) {
      out.push({ t: wa[i], kind: 'del' })
      i++
    } else {
      out.push({ t: wb[j], kind: 'add' })
      j++
    }
  }
  while (i < n) {
    out.push({ t: wa[i], kind: 'del' })
    i++
  }
  while (j < m) {
    out.push({ t: wb[j], kind: 'add' })
    j++
  }
  return out
}
