import { lnColOf } from './edit'
import { wordAtOffset } from './definitions'

export interface Range {
  s: number
  e: number
}

export const normRanges = (rs: Range[]): Range[] => {
  const seen = new Set<string>()
  const out: Range[] = []
  for (const r of [...rs].sort((a, b) => a.s - b.s)) {
    const k = `${r.s}:${r.e}`
    if (!seen.has(k)) {
      seen.add(k)
      out.push(r)
    }
  }
  return out
}

export function nextOccurrence(content: string, word: string, from: number): number {
  if (!word) return -1
  return content.indexOf(word, Math.max(0, from))
}

export function allOccurrences(content: string, word: string): Range[] {
  const out: Range[] = []
  if (!word) return out
  let i = content.indexOf(word)
  while (i >= 0) {
    out.push({ s: i, e: i + word.length })
    i = content.indexOf(word, i + word.length)
  }
  return out
}

export function addOccurrence(content: string, ranges: Range[], caret: number): Range[] {
  const w0 = wordAtOffset(content, caret)
  if (!w0.w) return ranges
  const from = ranges.length ? ranges[ranges.length - 1].e : w0.s
  const idx = nextOccurrence(content, w0.w, from)
  if (idx < 0) return ranges
  return normRanges([...ranges, { s: idx, e: idx + w0.w.length }])
}

export function applyMultiEdit(content: string, ranges: Range[], key: string): { content: string; caret: number } {
  const rs = [...ranges].sort((a, b) => b.s - a.s)
  let nv = content
  for (const r of rs) {
    if (key === 'Backspace') {
      nv = r.s === r.e && r.s > 0 ? nv.slice(0, r.s - 1) + nv.slice(r.s) : nv.slice(0, r.s) + nv.slice(r.e)
    } else if (key === 'Delete') {
      nv = nv.slice(0, r.s) + nv.slice(r.s === r.e ? r.s + 1 : r.e)
    } else {
      nv = nv.slice(0, r.s) + key + nv.slice(r.e)
    }
  }
  const last = [...ranges].sort((a, b) => a.s - b.s)[ranges.length - 1]
  const off = key === 'Backspace' ? -1 : key === 'Delete' ? 0 : key.length
  return { content: nv, caret: Math.max(0, last.s + off) }
}

export interface ColSel {
  col: number
  lineA: number
  lineB: number
}

export function columnRanges(content: string, anchor: number, pos: number): ColSel & { ranges: Range[] } {
  const a = lnColOf(content, anchor)
  const b = lnColOf(content, pos)
  const lineA = Math.min(a.ln, b.ln) - 1
  const lineB = Math.max(a.ln, b.ln) - 1
  const col = Math.min(a.col, b.col) - 1
  const lines = content.split('\n')
  const ranges: Range[] = []
  for (let l = lineA; l <= lineB && l < lines.length; l++) {
    const start = lines.slice(0, l).reduce((x, y) => x + y.length + 1, 0)
    ranges.push({ s: start, e: Math.max(start, Math.min(start + col, start + lines[l].length)) })
  }
  return { col, lineA, lineB, ranges }
}

export function columnEdit(content: string, cs: ColSel, text: string, mode: 'ins' | 'del' = 'ins'): { content: string; caret: number } {
  const lines = content.split('\n')
  const next = lines.map((line, l) => {
    if (l < cs.lineA || l > cs.lineB) return line
    if (mode === 'ins') {
      const padded = line.length < cs.col ? line + ' '.repeat(cs.col - line.length) : line
      return padded.slice(0, cs.col) + text + padded.slice(cs.col)
    }
    const at = cs.col - 1
    if (at < 0 || at >= line.length) return line
    return line.slice(0, at) + line.slice(at + 1)
  })
  const caret = next.slice(0, cs.lineB).reduce((x, y) => x + y.length + 1, 0) + (mode === 'ins' ? cs.col + text.length : Math.max(0, cs.col - 1))
  return { content: next.join('\n'), caret }
}
