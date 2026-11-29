export interface Match {
  start: number
  end: number
  line: number
}

export interface FindOpts {
  regex: boolean
  caseSensitive: boolean
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function buildMatcher(query: string, opts: FindOpts): RegExp | null {
  if (!query) return null
  try {
    return new RegExp(opts.regex ? query : escRe(query), opts.caseSensitive ? 'g' : 'gi')
  } catch {
    return null
  }
}

export function findAll(content: string, query: string, opts: FindOpts): Match[] {
  const re = buildMatcher(query, opts)
  if (!re) return []
  const out: Match[] = []
  let m: RegExpExecArray | null
  let guard = 0
  while ((m = re.exec(content)) !== null) {
    if (++guard > 100000) break
    const line = content.slice(0, m.index).split('\n').length - 1
    out.push({ start: m.index, end: m.index + m[0].length, line })
    if (m[0].length === 0) re.lastIndex++
  }
  return out
}

export function replaceIn(content: string, query: string, repl: string, opts: FindOpts): { content: string; count: number } {
  const re = buildMatcher(query, opts)
  if (!re) return { content, count: 0 }
  let count = 0
  const out = content.replace(re, (...args) => {
    count++
    if (!opts.regex) return repl
    const groups = args.slice(1, -2) as string[]
    return repl.replace(/\$(\d+)/g, (_, g) => groups[Number(g) - 1] ?? '')
  })
  return { content: out, count }
}

export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim()
  const t = text.toLowerCase()
  if (!q) return 0
  let qi = 0
  let score = 0
  let streak = 0
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++
      streak++
      score += 1 + streak * 2
      if (ti === 0 || t[ti - 1] === '/' || t[ti - 1] === '-' || t[ti - 1] === '_' || t[ti - 1] === '.' || t[ti - 1] === ' ') score += 6
    } else {
      streak = 0
    }
  }
  if (qi < q.length) return -1
  return score - t.length * 0.01
}

export function fuzzyMatch(query: string, text: string): boolean {
  return fuzzyScore(query, text) >= 0
}

export function fuzzyRank<T>(query: string, items: T[], label: (item: T) => string): T[] {
  return items
    .map((item) => ({ item, s: fuzzyScore(query, label(item)) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.item)
}

export interface Symbol {
  name: string
  line: number
  kind: string
}

export function symbolIndex(content: string, lang: string): Symbol[] {
  const lines = content.split('\n')
  const out: Symbol[] = []
  const pats: [RegExp, string][] =
    lang === 'python' || lang === 'ruby'
      ? [[/^\s*def\s+([A-Za-z_]\w*)/, 'fonction'], [/^\s*class\s+([A-Za-z_]\w*)/, 'classe']]
      : [
          [/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/, 'fonction'],
          [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/, 'constante'],
          [/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, 'classe'],
          [/^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/, 'interface'],
          [/^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)/, 'type'],
          [/^\s*(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)/, 'enum'],
          [/^\s*<([A-Za-z][\w-]*)[^>]*\bid=["']([^"']+)["']/, 'id']
        ]
  lines.forEach((l, i) => {
    for (const [re, kind] of pats) {
      const m = l.match(re)
      if (m) {
        out.push({ name: m[2] ?? m[1], line: i, kind })
        break
      }
    }
  })
  return out
}

export function applyRepl(repl: string, matchText: string, query: string, regex: boolean): string {
  if (!regex) return repl
  try {
    const m = new RegExp(`^(?:${query})$`, 'i').exec(matchText)
    if (!m) return repl
    return repl.replace(/\$(\d+)/g, (_, g) => m[Number(g)] ?? '')
  } catch {
    return repl
  }
}
