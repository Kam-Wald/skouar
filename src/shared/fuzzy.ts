// Recherche floue partagée (palette de commandes Ctrl+K, etc.)

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

export function fuzzyScore(query: string, text: string): number {
  const q = fold(query).trim()
  const t = fold(text)
  if (!q) return 0
  let qi = 0
  let score = 0
  let streak = 0
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++
      streak++
      score += 1 + streak * 2
      if (ti === 0 || t[ti - 1] === ' ' || t[ti - 1] === '-' || t[ti - 1] === '/') score += 6
    } else {
      streak = 0
    }
  }
  if (qi < q.length) return -1
  return score - t.length * 0.01
}

export function fuzzyRank<T>(query: string, items: T[], label: (item: T) => string): T[] {
  if (!query.trim()) return items
  return items
    .map((item) => ({ item, s: fuzzyScore(query, label(item)) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.item)
}
