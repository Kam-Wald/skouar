import type { Borders, CellStyle, CfRule, Sheet, StylePatch } from './logic'
import { boxMax, cfBoxOf, cfMatch, colSparkMax } from './logic'
import { keyOf } from './models'

export interface CssParts {
  text: React.CSSProperties
  borders: React.CSSProperties
}

export function textCss(s: CellStyle | undefined): React.CSSProperties {
  const st: React.CSSProperties = {}
  if (s?.bold) st.fontWeight = 'bold'
  if (s?.italic) st.fontStyle = 'italic'
  if (s?.underline) st.textDecoration = 'underline'
  if (s?.fontFamily) st.fontFamily = s.fontFamily
  if (s?.fontSize) st.fontSize = `${s.fontSize}px`
  if (s?.color) st.color = s.color
  if (s?.bg) st.backgroundColor = s.bg
  if (s?.align) st.textAlign = s.align
  return st
}

export function borderCss(b: Borders | undefined): React.CSSProperties {
  const st: React.CSSProperties = {}
  const side = (v: Borders[keyof Borders]): string => `${v!.w}px ${v!.style ?? 'solid'}${v!.color ? ' ' + v!.color : ''}`
  if (b?.t) st.borderTop = side(b.t)
  if (b?.b) st.borderBottom = side(b.b)
  if (b?.l) st.borderLeft = side(b.l)
  if (b?.r) st.borderRight = side(b.r)
  return st
}

export function cfRuleAt(sh: Sheet, c: number, r: number): CfRule | undefined {
  const cell = sh.cells[keyOf(c, r)]
  return sh.cf?.find((rule) => {
    const box = cfBoxOf(sh, rule)
    if (!box || c < box.c1 || c > box.c2 || r < box.r1 || r > box.r2) return false
    return cfMatch(rule, cell?.v ?? null)
  })
}

export function cfStyle(sh: Sheet, rule: CfRule, c: number, r: number): React.CSSProperties {
  const cell = sh.cells[keyOf(c, r)]
  if (rule.kind === 'databar' && typeof cell?.v === 'number') {
    const box = cfBoxOf(sh, rule)
    const mx = box ? boxMax(sh, box) : 0
    if (mx > 0) {
      const p = Math.min(100, Math.round((Math.abs(cell.v) / mx) * 100))
      return { background: `linear-gradient(to right, ${rule.bg} 0%, ${rule.bg} ${p}%, transparent ${p}%)` }
    }
    return {}
  }
  return { backgroundColor: rule.bg }
}

export function sparkPct(sh: Sheet, c: number, v: number): number | null {
  const mx = colSparkMax(sh, c)
  if (mx <= 0) return null
  return Math.min(100, Math.round((Math.abs(v) / mx) * 100))
}

export interface QuickStyle {
  id: string
  label: string
  patch: CellStyle
}

export const QUICK_STYLES: QuickStyle[] = [
  {
    id: 'title',
    label: 'Titre',
    patch: { bold: true, fontSize: 18, color: '#1e293b' }
  },
  {
    id: 'header',
    label: 'En-tête de tableau',
    patch: { bold: true, bg: '#ede9fe', color: '#4c1d95', align: 'center', borders: { t: { w: 2, style: 'solid', color: '#7c3aed' }, b: { w: 2, style: 'solid', color: '#7c3aed' } } }
  },
  {
    id: 'total',
    label: 'Total',
    patch: { bold: true, numFmt: 'number', decimals: 2, borders: { t: { w: 1, style: 'solid', color: '#64748b' } } }
  },
  {
    id: 'key',
    label: 'Chiffre-clé',
    patch: { bold: true, fontSize: 16, color: '#0d9488', align: 'right', numFmt: 'number', decimals: 2 }
  },
  {
    id: 'alert',
    label: 'Alerte',
    patch: { bold: true, color: '#b91c1c', bg: '#fee2e2' }
  }
]

export const GRID_FONTS: { label: string; value: string }[] = [
  { label: 'Sans système', value: 'system-ui, sans-serif' },
  { label: 'Inter', value: "'Inter', system-ui, sans-serif" },
  { label: 'Segoe UI', value: "'Segoe UI', system-ui, sans-serif" },
  { label: 'Atkinson Hyperlegible', value: "'Atkinson Hyperlegible', sans-serif" },
  { label: 'DM Sans', value: "'DM Sans', sans-serif" },
  { label: 'Work Sans', value: "'Work Sans', sans-serif" },
  { label: 'Noto Sans', value: "'Noto Sans', sans-serif" },
  { label: 'Monospace système', value: 'ui-monospace, Menlo, Consolas, monospace' },
  { label: 'JetBrains Mono', value: "'JetBrains Mono', monospace" },
  { label: 'Inconsolata', value: "'Inconsolata', monospace" }
]

export const GRID_FONT_KEY = 'skouar:taol:gridFont'
export const GRID_FONT_SIZE_KEY = 'skouar:taol:gridFontSize'

export function loadGridFont(): { family: string; size: number } {
  const family = localStorage.getItem(GRID_FONT_KEY) ?? ''
  const size = Number(localStorage.getItem(GRID_FONT_SIZE_KEY)) || 13
  return { family, size: Math.max(8, Math.min(24, size)) }
}

export function saveGridFont(family: string, size: number): void {
  if (family) localStorage.setItem(GRID_FONT_KEY, family)
  else localStorage.removeItem(GRID_FONT_KEY)
  localStorage.setItem(GRID_FONT_SIZE_KEY, String(Math.max(8, Math.min(24, Math.round(size)))))
}

export const CLEAR_PATCH: StylePatch = {
  bold: null,
  italic: null,
  underline: null,
  fontFamily: null,
  fontSize: null,
  color: null,
  bg: null,
  align: null,
  numFmt: null,
  decimals: null,
  spark: null,
  comment: null,
  borders: null
}
