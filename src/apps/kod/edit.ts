import { PAIRS } from './lib'
import { langOf } from './highlight'

export interface Sel {
  content: string
  selStart: number
  selEnd: number
}

export const HISTORY_CAP = 200

export function pushHist(hist: Sel[], snap: Sel, cap = HISTORY_CAP): Sel[] {
  return [...hist, snap].slice(-cap)
}

export function undoStep(hist: Sel[], future: Sel[], cur: Sel): { cur: Sel; hist: Sel[]; future: Sel[] } | null {
  if (!hist.length) return null
  return { cur: hist[hist.length - 1], hist: hist.slice(0, -1), future: [...future, cur] }
}

export function redoStep(hist: Sel[], future: Sel[], cur: Sel): { cur: Sel; hist: Sel[]; future: Sel[] } | null {
  if (!future.length) return null
  return { cur: future[future.length - 1], hist: [...hist, cur], future: future.slice(0, -1) }
}

export function plainInsert(s: Sel, text: string): Sel {
  const content = s.content.slice(0, s.selStart) + text + s.content.slice(s.selEnd)
  const caret = s.selStart + text.length
  return { content, selStart: caret, selEnd: caret }
}

export function typeChar(s: Sel, ch: string): Sel | null {
  const close = PAIRS[ch]
  if (!close) return null
  if (s.content[s.selEnd] === close && s.selStart === s.selEnd) {
    return { content: s.content, selStart: s.selStart + 1, selEnd: s.selEnd + 1 }
  }
  if ((ch === '"' || ch === "'") && s.selStart === s.selEnd && /[\wÀ-ɏ]/.test(s.content[s.selStart - 1] ?? '')) {
    return plainInsert(s, ch)
  }
  const sel = s.content.slice(s.selStart, s.selEnd)
  const content = s.content.slice(0, s.selStart) + ch + sel + close + s.content.slice(s.selEnd)
  if (sel) return { content, selStart: s.selStart + 1, selEnd: s.selStart + 1 + sel.length }
  return { content, selStart: s.selStart + 1, selEnd: s.selStart + 1 }
}

export function indentSelection(s: Sel, tabSize: number, dedent: boolean): Sel {
  const spaces = ' '.repeat(tabSize)
  if (s.selEnd > s.selStart) {
    const block = s.content.slice(s.selStart, s.selEnd)
    const next = dedent
      ? block.split('\n').map((l) => l.replace(new RegExp(`^ {1,${tabSize}}`), '')).join('\n')
      : block.split('\n').map((l) => spaces + l).join('\n')
    const content = s.content.slice(0, s.selStart) + next + s.content.slice(s.selEnd)
    return { content, selStart: s.selStart, selEnd: s.selStart + next.length }
  }
  const lineStart = s.content.lastIndexOf('\n', s.selStart - 1) + 1
  const cur = s.content.slice(lineStart, s.selStart)
  if (dedent) {
    const m = cur.match(new RegExp(`^ {1,${tabSize}}`))
    if (!m) return s
    const content = s.content.slice(0, lineStart) + cur.slice(m[0].length) + s.content.slice(s.selStart)
    const caret = s.selStart - m[0].length
    return { content, selStart: caret, selEnd: caret }
  }
  const content = s.content.slice(0, s.selStart) + spaces + s.content.slice(s.selEnd)
  return { content, selStart: s.selStart + spaces.length, selEnd: s.selStart + spaces.length }
}

export function enterIndent(s: Sel, tabSize: number): Sel | null {
  const lineStart = s.content.lastIndexOf('\n', s.selStart - 1) + 1
  const curLine = s.content.slice(lineStart, s.selStart)
  const indent = curLine.match(/^\s*/)?.[0] ?? ''
  const extra = /[{(\[]$/.test(curLine.trimEnd()) ? ' '.repeat(tabSize) : ''
  if (!indent && !extra) return null
  const ins = '\n' + indent + extra
  return plainInsert(s, ins)
}

export function commentTokenFor(name: string): { tok: string; close?: string } | null {
  const lang = langOf(name)
  if (['py', 'python', 'rb', 'ruby', 'sh', 'bash', 'yaml', 'toml', 'ini', 'env'].includes(lang)) return { tok: '#' }
  if (['html', 'xml', 'svg', 'vue', 'svelte'].includes(lang)) return { tok: '<!--', close: '-->' }
  if (lang === 'sql') return { tok: '--' }
  if (lang === 'md' || lang === 'markdown' || lang === 'text' || lang === 'diff') return null
  return { tok: '//' }
}

export function toggleComment(s: Sel, tok: string, close?: string): Sel {
  const ls = s.content.slice(0, s.selStart).split('\n').length - 1
  const le = s.content.slice(0, s.selEnd).split('\n').length - 1
  const arr = s.content.split('\n')
  const seg = arr.slice(ls, le + 1)
  const nonEmpty = seg.filter((l) => l.trim())
  const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => l.trimStart().startsWith(tok))
  const next = seg.map((l) => {
    if (!l.trim()) return l
    const ind = l.match(/^\s*/)?.[0] ?? ''
    if (allCommented) {
      let t = l.trimStart().slice(tok.length)
      if (close && t.trimEnd().endsWith(close)) t = t.trimEnd().slice(0, -close.length).trimEnd()
      return ind + t.replace(/^ /, '')
    }
    return ind + tok + ' ' + l.trimStart() + (close ? ' ' + close : '')
  })
  arr.splice(ls, le - ls + 1, ...next)
  const content = arr.join('\n')
  const newLines = content.split('\n')
  const lineOf = (pos: number): number => s.content.slice(0, pos).split('\n').length - 1
  const lineStartOf = (pos: number): number => s.content.lastIndexOf('\n', pos - 1) + 1
  const adj = (pos: number): number => {
    const l = lineOf(pos)
    const col = pos - lineStartOf(pos)
    const nl = newLines[Math.min(l, newLines.length - 1)] ?? ''
    const nls = newLines.slice(0, l).reduce((a, x) => a + x.length + 1, 0)
    return nls + Math.min(col, nl.length)
  }
  return { content, selStart: adj(s.selStart), selEnd: adj(s.selEnd) }
}

export function duplicateLine(s: Sel): Sel {
  if (s.selStart === s.selEnd) {
    const ls = s.content.slice(0, s.selStart).split('\n').length - 1
    const line = s.content.split('\n')[ls]
    return plainInsert({ ...s, selEnd: s.selStart }, '\n' + line)
  }
  const ins = s.content.slice(s.selStart, s.selEnd)
  const content = s.content.slice(0, s.selEnd) + ins + s.content.slice(s.selEnd)
  return { content, selStart: s.selEnd + ins.length, selEnd: s.selEnd + ins.length }
}

export function moveLine(s: Sel, dir: -1 | 1): Sel | null {
  const ls = s.content.slice(0, s.selStart).split('\n').length - 1
  const le = s.content.slice(0, s.selEnd).split('\n').length - 1
  const arr = s.content.split('\n')
  const to = dir === -1 ? ls - 1 : le + 1
  if (to < 0 || to >= arr.length) return null
  const block = arr.slice(ls, le + 1)
  arr.splice(ls, le - ls + 1)
  arr.splice(dir === -1 ? to : le + 1, 0, ...block)
  const content = arr.join('\n')
  const nl = dir === -1 ? ls - 1 : ls + 1
  const off = content.split('\n').slice(0, nl).reduce((a, l) => a + l.length + 1, 0)
  const len = le > ls ? block.join('\n').length : 0
  return { content, selStart: off, selEnd: off + len }
}

export function lnColOf(content: string, pos: number): { ln: number; col: number } {
  const before = content.slice(0, Math.min(pos, content.length))
  const ln = before.split('\n').length
  const col = before.length - (before.lastIndexOf('\n') + 1) + 1
  return { ln, col }
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => w.length > 0).length
}

export interface Fold {
  start: number
  saved: string[]
}

export function foldEnd(lines: string[], start: number): number {
  let d = 0
  for (let j = start; j < lines.length; j++) {
    d += (lines[j].match(/[{(\[]/g) ?? []).length - (lines[j].match(/[})\]]/g) ?? []).length
    if (d <= 0 && j > start) return j
  }
  return -1
}

export function foldableLines(lines: string[]): Set<number> {
  const set = new Set<number>()
  for (let i = 0; i < lines.length; i++) {
    const opens = (lines[i].match(/[{(\[]/g) ?? []).length
    const closes = (lines[i].match(/[})\]]/g) ?? []).length
    if (opens - closes > 0 && foldEnd(lines, i) > i + 1) set.add(i)
  }
  return set
}

const placeholder = (line: string, n: number): string => (line.match(/^\s*/)?.[0] ?? '') + '⋯ ' + n + ' lignes'

export function foldAt(content: string, start: number, folds: Fold[]): { content: string; folds: Fold[] } | null {
  const arr = content.split('\n')
  if (folds.some((f) => f.start === start)) return null
  const end = foldEnd(arr, start)
  if (end <= start + 1) return null
  const saved = arr.slice(start, end + 1)
  const next = [...arr.slice(0, start + 1), placeholder(arr[start], end - start), ...arr.slice(end + 1)]
  const shift = end - start - 1
  const adjusted = folds
    .filter((f) => f.start < start || f.start > end)
    .map((f) => (f.start > end ? { ...f, start: f.start - shift } : f))
  return { content: next.join('\n'), folds: [...adjusted, { start, saved }] }
}

export function unfoldAt(content: string, start: number, folds: Fold[]): { content: string; folds: Fold[] } | null {
  const f = folds.find((x) => x.start === start)
  if (!f) return null
  const arr = content.split('\n')
  arr.splice(start + 1, 1, ...f.saved.slice(1))
  const shift = f.saved.length - 2
  const adjusted = folds
    .filter((x) => x.start !== start)
    .map((x) => (x.start > start ? { ...x, start: x.start + shift } : x))
  return { content: arr.join('\n'), folds: adjusted }
}

export function foldAll(content: string, folds: Fold[]): { content: string; folds: Fold[] } {
  const arr = content.split('\n')
  const foldable = foldableLines(arr)
  const foldedStarts = new Set(folds.map((f) => f.start))
  const next: Fold[] = [...folds]
  let nv = content
  for (const start of [...foldable].sort((a, b) => b - a)) {
    if (foldedStarts.has(start)) continue
    const r = foldAt(nv, start, next)
    if (!r) continue
    nv = r.content
    next.length = 0
    next.push(...r.folds)
  }
  return { content: nv, folds: next }
}

export function unfoldAll(content: string, folds: Fold[]): { content: string; folds: Fold[] } {
  let nv = content
  let fs = folds
  for (const f of [...folds].sort((a, b) => b.start - a.start)) {
    const r = unfoldAt(nv, f.start, fs)
    if (!r) continue
    nv = r.content
    fs = r.folds
  }
  return { content: nv, folds: fs }
}

const selOrAll = (s: Sel): { from: number; to: number } => (s.selEnd > s.selStart ? { from: s.selStart, to: s.selEnd } : { from: 0, to: s.content.length })

export function cmdSortLines(s: Sel, dir: 1 | -1): Sel {
  const { from, to } = selOrAll(s)
  const before = s.content.slice(0, from)
  const seg = s.content.slice(from, to)
  const after = s.content.slice(to)
  const lines = seg.split('\n').sort((a, b) => (dir === 1 ? a.localeCompare(b, 'fr') : b.localeCompare(a, 'fr')))
  const next = lines.join('\n')
  return { content: before + next + after, selStart: from, selEnd: from + next.length }
}

export function cmdUniqLines(s: Sel): Sel {
  const { from, to } = selOrAll(s)
  const before = s.content.slice(0, from)
  const seg = s.content.slice(from, to)
  const after = s.content.slice(to)
  const seen = new Set<string>()
  const next = seg.split('\n').filter((l) => (seen.has(l) ? false : (seen.add(l), true))).join('\n')
  return { content: before + next + after, selStart: from, selEnd: from + next.length }
}

export function cmdTabsSpaces(s: Sel, tabSize: number, toTabs: boolean): Sel {
  const { from, to } = selOrAll(s)
  const before = s.content.slice(0, from)
  const seg = s.content.slice(from, to)
  const after = s.content.slice(to)
  const sp = ' '.repeat(tabSize)
  const next = toTabs ? seg.replace(new RegExp(`^ {${tabSize}}`, 'gm'), '\t') : seg.replace(/\t/g, sp)
  return { content: before + next + after, selStart: from, selEnd: from + next.length }
}

export function cmdCase(s: Sel, mode: 'upper' | 'lower' | 'capitalize'): Sel {
  const { from, to } = selOrAll(s)
  const seg = s.content.slice(from, to)
  const next =
    mode === 'upper' ? seg.toUpperCase() : mode === 'lower' ? seg.toLowerCase() : seg.replace(/(^|\s)([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase())
  return { content: s.content.slice(0, from) + next + s.content.slice(to), selStart: from, selEnd: from + next.length }
}
