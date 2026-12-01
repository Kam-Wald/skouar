import { SKOUAR_VERSION } from '../version'
import { STATUS_LABELS, type CheckLine, type DiagCategory, type GuidedResult } from './model'

export interface ReportInput {
  description: string
  categories: DiagCategory[]
  selectedCategoryIds: string[]
  guided: GuidedResult[]
  meta: { mode: string; browser: string; os: string }
}

const lineToText = (l: CheckLine): string => {
  const parts = [`- ${l.label} : ${l.value ?? STATUS_LABELS[l.status]}${l.estimated ? ' (estimé)' : ''} — ${STATUS_LABELS[l.status]}`]
  if (l.detail) parts.push(`  ${l.detail}`)
  if (l.action) parts.push(`  Action proposée : ${l.action}`)
  return parts.join('\n')
}

export function buildReportText(input: ReportInput): string {
  const now = new Date()
  const out: string[] = []
  out.push('FICHE D’ASSISTANCE SKOUAR')
  out.push(`Générée le ${now.toLocaleString('fr-FR')} — 100 % en local, aucune donnée de projet incluse.`)
  out.push('')
  out.push('== Problème décrit ==')
  out.push(sanitizeDescription(input.description) || '(aucune description fournie)')
  out.push('')
  out.push('== Environnement ==')
  out.push(`- Version de Skouar : ${SKOUAR_VERSION}`)
  out.push(`- Mode d’ouverture : ${input.meta.mode}`)
  out.push(`- Navigateur (famille, indicatif) : ${input.meta.browser}`)
  out.push(`- Système (famille, indicatif) : ${input.meta.os}`)
  out.push('')
  for (const c of input.categories) {
    if (!input.selectedCategoryIds.includes(c.id)) continue
    out.push(`== ${c.icon} ${c.title} ==`)
    for (const l of c.lines) out.push(lineToText(l))
    out.push('')
  }
  const guided = input.guided
  if (guided.length) {
    out.push('== Tests guidés exécutés ==')
    for (const g of guided) {
      out.push(`- ${g.label} — ${STATUS_LABELS[g.status]}${g.value ? ` : ${g.value}` : ''} (le ${new Date(g.ranAt).toLocaleString('fr-FR')})`)
      if (g.detail) out.push(`  ${g.detail}`)
    }
    out.push('')
  }
  out.push('Note : cette fiche ne contient ni identifiants de périphériques, ni noms de fichiers, ni contenus de documents.')
  return out.join('\n')
}

export function reportFileName(): string {
  return `skouar-assistance-${new Date().toISOString().slice(0, 10)}.txt`
}

export function sanitizeDescription(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 2000)
}
