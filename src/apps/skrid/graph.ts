import type { SkridDoc } from './store'

export interface GraphNode {
  id: string
  title: string
  x: number
  y: number
}

export interface GraphEdge {
  from: string
  to: string
  label: string
}

export interface Relation {
  name: string
  nature: string
}

export function parseRelations(fields?: Record<string, string>): Relation[] {
  const rel = fields?.Relations ?? ''
  return rel
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(.+?)\s*:\s*(.+)$/.exec(l)
      return m ? { name: m[1].trim(), nature: m[2].trim() } : { name: l, nature: '' }
    })
}

export function buildGraph(docs: SkridDoc[]): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const persos = docs.filter((d) => d.kind === 'fiche' && d.ficheType === 'perso')
  const byName = new Map<string, SkridDoc>()
  for (const p of persos) {
    byName.set(p.title.trim().toLowerCase(), p)
    const nom = p.fields?.Nom?.trim()
    if (nom) byName.set(nom.toLowerCase(), p)
  }
  const n = persos.length
  const nodes: GraphNode[] = persos.map((p, i) => ({
    id: p.id,
    title: p.fields?.Nom?.trim() || p.title.trim() || 'Sans nom',
    x: 400 + 260 * Math.cos((2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2),
    y: 250 + 200 * Math.sin((2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2)
  }))
  const edges: GraphEdge[] = []
  const seen = new Set<string>()
  for (const p of persos) {
    for (const r of parseRelations(p.fields)) {
      const t = byName.get(r.name.toLowerCase())
      if (t && t.id !== p.id) {
        const key = [p.id, t.id].sort().join('|') + '|' + r.nature
        if (!seen.has(key)) {
          seen.add(key)
          edges.push({ from: p.id, to: t.id, label: r.nature })
        }
      }
    }
  }
  return { nodes, edges }
}

const dateOf = (d: SkridDoc): number => {
  const s = (d.fields?.Date ?? '').trim()
  const m = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(s)
  if (m) return new Date(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[2]) - 1, Number(m[1])).getTime()
  const t = Date.parse(s)
  return Number.isNaN(t) ? d.updatedAt : t
}

export function sortEvents(docs: SkridDoc[]): SkridDoc[] {
  return docs
    .filter((d) => d.kind === 'fiche' && d.ficheType === 'event')
    .slice()
    .sort((a, b) => dateOf(a) - dateOf(b))
}
