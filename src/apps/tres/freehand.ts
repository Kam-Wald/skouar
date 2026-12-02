import { getStroke } from 'perfect-freehand'
import type { StrokePoint } from './model'

export interface OutlinePoint {
  x: number
  y: number
}

/**
 * Contour fermé d'un trait à partir de ses points et pressions (perfect-freehand).
 * Le modèle conserve points + pressions : le contour est recalculable à tout moment.
 */
export function strokeOutline(points: StrokePoint[], width: number): OutlinePoint[] {
  if (!points.length) return []
  if (points.length === 1) {
    const p = points[0]
    const r = width / 2
    return [
      { x: p.x - r, y: p.y - r },
      { x: p.x + r, y: p.y - r },
      { x: p.x + r, y: p.y + r },
      { x: p.x - r, y: p.y + r }
    ]
  }
  const input = points.map((p) => ({ x: p.x, y: p.y, pressure: p.p > 0 ? p.p : 1 }))
  const outline = getStroke(input, {
    size: Math.max(0.5, width),
    thinning: 0.55,
    smoothing: 0.55,
    streamline: 0,
    easing: (t) => t
  })
  return outline.map(([x, y]) => ({ x, y }))
}
