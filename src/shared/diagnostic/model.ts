export type CheckStatus = 'verified' | 'to-check' | 'unavailable' | 'denied' | 'not-tested'

export const STATUS_LABELS: Record<CheckStatus, string> = {
  verified: 'Vérifié',
  'to-check': 'À vérifier',
  unavailable: 'Indisponible',
  denied: 'Permission refusée',
  'not-tested': 'Non testé'
}

export interface CheckLine {
  id: string
  label: string
  value?: string
  status: CheckStatus
  detail?: string
  estimated?: boolean
  action?: string
}

export interface DiagCategory {
  id: string
  title: string
  icon: string
  lines: CheckLine[]
}

export type Severity = 'ok' | 'warn' | 'ko' | 'info'

const STATUS_RANK: Record<CheckStatus, number> = {
  verified: 0,
  'not-tested': 1,
  unavailable: 2,
  'to-check': 3,
  denied: 4
}

export function lineSeverity(l: CheckLine): Severity {
  if (l.status === 'denied') return 'ko'
  if (l.status === 'to-check' && l.action) return 'warn'
  if (l.status === 'unavailable') return 'info'
  return 'ok'
}

export function categorySeverity(c: DiagCategory): Severity {
  let worst: Severity = 'ok'
  const rank = { ok: 0, info: 1, warn: 2, ko: 3 }
  for (const l of c.lines) {
    const s = lineSeverity(l)
    if (rank[s] > rank[worst]) worst = s
  }
  return worst
}

export function synthese(categories: DiagCategory[]): { text: string; severity: Severity } {
  const ko = categories.filter((c) => categorySeverity(c) === 'ko')
  const warn = categories.filter((c) => categorySeverity(c) === 'warn')
  if (ko.length) return { text: `${ko.length} point(s) à traiter en priorité (${ko.map((c) => c.title).join(', ')})`, severity: 'ko' }
  if (warn.length) return { text: `${warn.length} vérification(s) à faire (${warn.map((c) => c.title).join(', ')})`, severity: 'warn' }
  const notTested = categories.reduce((n, c) => n + c.lines.filter((l) => l.status === 'not-tested' || l.status === 'to-check').length, 0)
  if (notTested) return { text: `Tout semble en ordre — ${notTested} contrôle(s) non testé(s), lance-les si tu as un doute`, severity: 'ok' }
  return { text: 'Tous les contrôles disponibles sont passés', severity: 'ok' }
}

export interface GuidedResult {
  testId: string
  label: string
  ranAt: number
  status: CheckStatus
  value?: string
  detail?: string
}

export const LAST_BACKUP_KEY = 'skouar:lastBackupExport'

export function readLastBackup(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_BACKUP_KEY))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}

export function stampLastBackup(ts = Date.now()): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(ts))
  } catch {
    // stockage indisponible : le diagnostic affichera « indisponible »
  }
}
