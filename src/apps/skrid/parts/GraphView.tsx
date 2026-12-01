import type { GraphEdge, GraphNode } from '../graph'

interface Props {
  nodes: GraphNode[]
  edges: GraphEdge[]
  label?: string
  empty?: string
  openLabel?: (title: string) => string
  onOpen: (id: string) => void
}

export default function GraphView({ nodes, edges, onOpen, label = 'Carte des relations entre personnages', empty = 'Aucun personnage', openLabel = (title) => `Ouvrir la fiche ${title}` }: Props): JSX.Element {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return (
    <svg className="skrid-graph" viewBox="0 0 800 500" role="img" aria-label={label}>
      {edges.map((e, i) => {
        const a = byId.get(e.from)
        const b = byId.get(e.to)
        if (!a || !b) return null
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="skrid-graph-edge" />
            <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} className="skrid-graph-label" textAnchor="middle">
              {e.label}
            </text>
          </g>
        )
      })}
      {nodes.map((n) => (
        <g key={n.id} className="skrid-graph-node" onClick={() => onOpen(n.id)} role="button" tabIndex={0} aria-label={openLabel(n.title)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(n.id) } }}>
          <circle cx={n.x} cy={n.y} r={34} />
          <text x={n.x} y={n.y + 4} textAnchor="middle">
            {n.title.length > 12 ? `${n.title.slice(0, 11)}…` : n.title}
          </text>
        </g>
      ))}
      {nodes.length === 0 && <text x={400} y={250} textAnchor="middle" className="skrid-graph-label">{empty}</text>}
    </svg>
  )
}
