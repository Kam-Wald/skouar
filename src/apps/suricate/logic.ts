import type { Line } from '../skrid/pdf'
export const DAY = 86400000

export const dayKey = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const dayKeyOf = (at: number): string => dayKey(new Date(at))

export function ageOf(birth: string | undefined | null, now = Date.now()): string {
  if (!birth) return ''
  const b = new Date(birth)
  if (Number.isNaN(b.getTime())) return ''
  let months = (now - b.getTime()) / (DAY * 30.44)
  if (months < 0) months = 0
  if (months < 1) return `${Math.max(0, Math.round(months * 30.44))} jours`
  if (months < 24) return `${Math.round(months)} mois`
  const years = Math.floor(months / 12)
  const rem = Math.round(months % 12)
  return rem ? `${years} ans ${rem} mois` : `${years} ans`
}

export interface WeightPoint {
  at: number
  value: number
}

export function deltaPct(value: number, ref: number): number {
  if (!ref) return 0
  return ((value - ref) / ref) * 100
}

export const DEFAULT_ALERT_CONFIG = { suddenLossPct: 5, cumulativeLossPct: 10 }

export type WeightAlertKind = 'sudden' | 'cumulative'

export interface WeightAlert {
  kind: WeightAlertKind
  pct: number
}

export function measureAlert(
  value: number,
  ref: number | undefined,
  cfg: { suddenLossPct?: number; cumulativeLossPct?: number } | undefined,
  prev: WeightPoint | undefined,
  allSinceRef: WeightPoint[] = []
): WeightAlert | null {
  if (!ref || !value) return null
  const sudden = -(cfg?.suddenLossPct ?? DEFAULT_ALERT_CONFIG.suddenLossPct)
  const cumulative = -(cfg?.cumulativeLossPct ?? DEFAULT_ALERT_CONFIG.cumulativeLossPct)
  if (prev && prev.value > 0) {
    const p = deltaPct(value, prev.value)
    if (p <= sudden) return { kind: 'sudden', pct: p }
  }
  const base = allSinceRef.length ? allSinceRef[0].value : ref
  const p = deltaPct(value, base)
  if (p <= cumulative) return { kind: 'cumulative', pct: p }
  return null
}

export type Trend = 'up' | 'down' | 'stable'

export function weightTrend(pts: WeightPoint[], windowDays = 30, now = Date.now()): Trend {
  const w = pts.filter((p) => p.at >= now - windowDays * DAY)
  if (w.length < 2) return 'stable'
  const first = w[0].value
  const last = w[w.length - 1].value
  if (!first) return 'stable'
  const p = deltaPct(last, first)
  if (p > 2) return 'up'
  if (p < -2) return 'down'
  return 'stable'
}

export const EVERY_KINDS: { id: string; label: string; days: number }[] = [
  { id: 'daily', label: 'tous les jours', days: 1 },
  { id: 'weekly', label: 'toutes les semaines', days: 7 },
  { id: 'monthly', label: 'tous les mois', days: 30 },
  { id: 'yearly', label: 'tous les ans', days: 365 }
]

export function nextOccurrence(every: string, from: number): number {
  const k = EVERY_KINDS.find((e) => e.id === every)
  if (!k) return from
  if (every === 'monthly') {
    const d = new Date(from)
    d.setMonth(d.getMonth() + 1)
    return d.getTime()
  }
  if (every === 'yearly') {
    const d = new Date(from)
    d.setFullYear(d.getFullYear() + 1)
    return d.getTime()
  }
  return from + k.days * DAY
}

export interface DueItem {
  id: string
  label: string
  at: number
  animalId?: string
  kind?: string
}

export function upcoming<T extends { nextAt: number; id: string; label: string }>(items: T[], now: number, withinDays = 15): (T & { inDays: number })[] {
  return items
    .filter((i) => i.nextAt >= now - 30 * DAY && i.nextAt <= now + withinDays * DAY)
    .map((i) => ({ ...i, inDays: Math.max(0, Math.round((i.nextAt - now) / DAY)) }))
    .sort((a, b) => a.nextAt - b.nextAt)
}

export function dueReminders<T extends { at: number }>(items: T[], now: number, windowMs = 60000): T[] {
  return items.filter((r) => r.at <= now && r.at >= now - windowMs)
}

export interface DefaultAlert {
  signal: string
  delay: string
  meaning: string
}

export const DEFAULT_ALERTS: DefaultAlert[] = [
  { signal: 'Perte de poids brutale', delay: 'Appeler le vétérinaire aujourd’hui', meaning: 'Une perte supérieure au seuil configuré en peu de temps mérite une consultation rapide.' },
  { signal: 'Perte de poids cumulée', delay: 'Appeler le vétérinaire pour un rendez-vous dans les prochains jours', meaning: 'Une baisse progressive mais régulière du poids peut signaler un problème chronique.' },
  { signal: 'Vomissements répétés', delay: 'Appeler le vétérinaire si cela dure plus de 24 h', meaning: 'Des vomissements fréquents peuvent déshydrater l’animal.' },
  { signal: 'Diarrhée persistante', delay: 'Appeler le vétérinaire au-delà de 24 h', meaning: 'Une diarrhée qui dure déshydrate et fatigue.' },
  { signal: 'Perte d’appétit', delay: 'Appeler si l’animal ne mange plus depuis 24 h', meaning: 'Un animal qui refuse de manger est un signal à prendre au sérieux.' },
  { signal: 'Léthargie inhabituelle', delay: 'Appeler le vétérinaire aujourd’hui', meaning: 'Un animal anormalement calme ou abattu peut être malade.' },
  { signal: 'Boiterie', delay: 'Appeler le vétérinaire si cela persiste plus de 24 h', meaning: 'Une boiterie peut cacher une douleur ou une blessure.' },
  { signal: 'Difficultés respiratoires', delay: 'URGENCE — appeler immédiatement', meaning: 'Toute gêne respiratoire est une urgence vitale.' },
  { signal: 'Convulsions', delay: 'URGENCE — appeler immédiatement', meaning: 'Une crise convulsive est une urgence vitale.' },
  { signal: 'Urine anormale (absence ou sang)', delay: 'Appeler le vétérinaire aujourd’hui', meaning: 'Un blocage urinaire est une urgence, surtout chez le chat mâle.' }
]

export function criticalStreak(checks: { day: string; results: Record<string, boolean> }[], itemId: string, now = Date.now(), maxDays = 7): number {
  let streak = 0
  for (let i = 0; i < maxDays; i++) {
    const d = dayKey(new Date(now - i * DAY))
    const c = checks.find((x) => x.day === d)
    if (c && c.results[itemId] === false) streak++
    else if (c) break
    else continue
  }
  return streak
}

export function groupByYear<T extends { at: number }>(items: T[]): { year: number; items: T[] }[] {
  const map = new Map<number, T[]>()
  for (const it of items) {
    const y = new Date(it.at).getFullYear()
    if (!map.has(y)) map.set(y, [])
    map.get(y)!.push(it)
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, its]) => ({ year, items: its.sort((a, b) => b.at - a.at) }))
}

export function relDate(at: number, now = Date.now()): string {
  const diff = Math.floor((now - at) / DAY)
  if (diff <= 0) return 'aujourd’hui'
  if (diff === 1) return 'hier'
  if (diff < 30) return `il y a ${diff} jours`
  return new Date(at).toLocaleDateString('fr-FR')
}

export const SPECIES = ['chien', 'chat', 'lapin', 'rongeur', 'oiseau', 'reptile', 'poisson', 'autre']
export const MED_KINDS: { id: string; label: string }[] = [
  { id: 'visite', label: 'Visite' },
  { id: 'vaccin', label: 'Vaccin' },
  { id: 'traitement', label: 'Traitement' },
  { id: 'mesure', label: 'Mesure au cabinet' }
]
export const SCHEDULE_KINDS = ['vaccin', 'pesée', 'rdv', 'rappel', 'toilettage', 'autre']
export const GARDE_SECTIONS: { id: string; label: string }[] = [
  { id: 'matin', label: 'Matin' },
  { id: 'jour', label: 'Au fil du jour' },
  { id: 'soir', label: 'Soir' }
]
export const SEVERITIES: { id: string; label: string }[] = [
  { id: 'interdit', label: 'Interdit' },
  { id: 'précaution', label: 'Précaution' },
  { id: 'ok', label: 'OK' }
]

export interface SearchHit {
  type: string
  label: string
  animal: string
  at?: number
  excerpt: string
}

export function searchAll(
  q: string,
  data: {
    animals: { id: string; name: string }[]
    journals: { id: string; animalId: string; at: number; text: string }[]
    medEvents: { id: string; animalId: string; at: number; motive?: string; clinic?: string; result?: string; prescription?: string }[]
    measures: { id: string; animalId: string; at: number; kind: string; value: number; note?: string }[]
    foods: { id: string; animalId: string; food: string; effect?: string; notes?: string; forWhom?: string; quantity?: string }[]
  }
): SearchHit[] {
  const query = q.trim().toLowerCase()
  if (!query) return []
  const nameOf = (id: string): string => data.animals.find((a) => a.id === id)?.name ?? ''
  const hits: SearchHit[] = []
  const push = (type: string, label: string, animalId: string, at: number | undefined, text: string): void => {
    const i = text.toLowerCase().indexOf(query)
    if (i < 0) return
    const start = Math.max(0, i - 40)
    hits.push({ type, label, animal: nameOf(animalId), at, excerpt: (start > 0 ? '…' : '') + text.slice(start, i + query.length + 40) + '…' })
  }
  for (const j of data.journals) push('Journal', 'Note', j.animalId, j.at, j.text)
  for (const e of data.medEvents) push('Événement médical', e.motive || e.clinic || 'Événement', e.animalId, e.at, [e.motive, e.clinic, e.result, e.prescription].filter(Boolean).join(' — '))
  for (const m of data.measures) push('Mesure', `${m.kind} : ${m.value}`, m.animalId, m.at, m.note ?? `${m.kind} = ${m.value}`)
  for (const f of data.foods) push('Alimentation', f.food, f.animalId, undefined, [f.food, f.effect, f.notes, f.forWhom, f.quantity].filter(Boolean).join(' — '))
  return hits
}

export const fmtKg = (v: number | undefined): string => (v === undefined || v === null ? '—' : `${String(v).replace('.', ',')} kg`)

export function photoOk(dataUrl: string, maxBytes = 8 * 1024 * 1024): boolean {
  return dataUrl.startsWith('data:image/') && dataUrl.length <= maxBytes * 1.4
}

export interface SrCustomKindLike {
  name: string
  unit?: string
  ref?: number
  alertPct?: number
}

export const PERIODS: { id: string; label: string; days: number }[] = [
  { id: '1m', label: '1 mois', days: 30 },
  { id: '3m', label: '3 mois', days: 91 },
  { id: '1a', label: '1 an', days: 365 },
  { id: 'tout', label: 'Tout', days: 0 }
]

export function periodOf(id: string): { id: string; label: string; days: number } {
  return PERIODS.find((x) => x.id === id) ?? PERIODS[PERIODS.length - 1]
}

export function pointsInPeriod(pts: WeightPoint[], periodId: string, now = Date.now()): WeightPoint[] {
  const p = periodOf(periodId)
  if (!p.days) return pts
  const from = now - p.days * DAY
  return pts.filter((x) => x.at >= from)
}

export interface KindOpt {
  kind: string
  label: string
  unit?: string
  ref?: number
  alertPct?: number
  custom?: boolean
}

export function kindsOf(animal: { customKinds?: SrCustomKindLike[] } | null, measures: { kind: string }[]): KindOpt[] {
  const out: KindOpt[] = [{ kind: 'poids', label: 'poids (kg)', unit: 'kg' }]
  for (const k of animal?.customKinds ?? []) {
    out.push({ kind: k.name, label: k.unit ? `${k.name} (${k.unit})` : k.name, unit: k.unit, ref: k.ref, alertPct: k.alertPct, custom: true })
  }
  for (const m of measures) {
    if (!out.some((o) => o.kind === m.kind)) out.push({ kind: m.kind, label: m.kind, custom: true })
  }
  return out
}

export function signalForAlertKind(alerts: { signal: string; delay: string; meaning: string }[], kind: 'sudden' | 'cumulative'): { signal: string; delay: string; meaning: string } | null {
  const needle = kind === 'sudden' ? 'brutale' : 'cumul'
  return alerts.find((a) => a.signal.toLowerCase().includes(needle)) ?? null
}

export function customKindAlert(value: number, k: SrCustomKindLike, prev: WeightPoint | undefined, all: WeightPoint[]): WeightAlert | null {
  if (!k.ref || !k.alertPct) return null
  return measureAlert(value, k.ref, { suddenLossPct: k.alertPct, cumulativeLossPct: k.alertPct }, prev, all)
}

export const SEV_RANK: Record<string, number> = { interdit: 0, précaution: 1, ok: 2 }

export function gardePdfLines(
  d: {
    animals: { id: string; name: string; species: string; refWeight?: number; summary?: string; alertConfig?: { suddenLossPct?: number; cumulativeLossPct?: number } }[]
    contacts: { name: string; usage: string; phone?: string; address?: string; hours?: string; notes?: string; priority: number }[]
    checkItems: { animalId: string | null; label: string; critical?: boolean }[]
    gardeItems: { section: string; text: string; order: number; animalId?: string }[]
    foodRules: { text: string; severity: string }[]
    alerts: { signal: string; delay: string }[]
  },
  now = Date.now()
): Line[] {
  const lines: Line[] = []
  const names = d.animals.map((a) => a.name).join(', ')
  lines.push({ text: `Document de garde${names ? ` — ${names}` : ''}`, size: 22, font: 2, indent: 0, gapBefore: 30, center: true })
  lines.push({ text: `Édité le ${new Date(now).toLocaleDateString('fr-FR')} — Skouar Suricate (100 % local)`, size: 10, font: 1, indent: 0, gapBefore: 6, center: true })

  const head = (t: string): void => {
    lines.push({ text: t, size: 15, font: 2, indent: 0, gapBefore: 22 })
  }
  const sub = (t: string): void => {
    lines.push({ text: t, size: 12, font: 2, indent: 6, gapBefore: 10 })
  }
  const item = (t: string): void => {
    lines.push({ text: `- ${t}`, size: 11, font: 1, indent: 12, gapBefore: 3 })
  }

  head('Contacts clés (urgence d’abord)')
  const contacts = [...d.contacts].sort((a, b) => (a.usage === 'urgence' ? 0 : 1) - (b.usage === 'urgence' ? 0 : 1) || a.priority - b.priority)
  if (!contacts.length) item('Aucun contact enregistré.')
  for (const c of contacts) {
    item(`${c.name}${c.usage === 'urgence' ? ' [URGENCE 24h/24]' : ''}${c.phone ? ` — tél. ${c.phone}` : ''}`)
    if (c.address) item(`   adresse : ${c.address}`)
    if (c.hours) item(`   horaires : ${c.hours}`)
    if (c.notes) item(`   notes : ${c.notes}`)
  }

  head('Gestes qui sauvent (appeler immédiatement)')
  const urgents = d.alerts.filter((a) => /urgence|immédiat/i.test(a.delay))
  if (!urgents.length) item('Voir la liste des signaux dans l’appli.')
  for (const a of urgents) item(`${a.signal} — ${a.delay}`)

  head('Checklists complètes')
  const generals = d.checkItems.filter((i) => i.animalId === null).sort((a, b) => 0)
  if (generals.length) {
    sub('Général')
    for (const i of generals) item(`[ ] ${i.label}${i.critical ? ' (critique)' : ''}`)
  }
  for (const a of d.animals) {
    const its = d.checkItems.filter((i) => i.animalId === a.id)
    if (!its.length) continue
    sub(a.name)
    for (const i of its) item(`[ ] ${i.label}${i.critical ? ' (critique)' : ''}`)
  }
  if (!d.checkItems.length) item('Aucune checklist définie.')

  head('Routine de garde')
  for (const sec of GARDE_SECTIONS) {
    const its = d.gardeItems.filter((g) => g.section === sec.id).sort((a, b) => a.order - b.order)
    if (!its.length) continue
    sub(sec.label)
    for (const g of its) {
      const an = g.animalId ? d.animals.find((a) => a.id === g.animalId)?.name : undefined
      item(`${an ? `${an} — ` : ''}${g.text}`)
    }
  }
  if (!d.gardeItems.length) item('Aucune étape de garde définie.')

  head('Alimentation — interdits et précautions')
  const rules = [...d.foodRules].sort((a, b) => (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9))
  if (!rules.length) item('Aucune règle alimentaire.')
  for (const r of rules) {
    const tag = r.severity === 'interdit' ? 'INTERDIT' : r.severity === 'précaution' ? 'Précaution' : 'OK'
    item(`[${tag}] ${r.text}`)
  }

  head('Particularités des compagnons')
  for (const a of d.animals) {
    const parts: string[] = [a.species]
    if (a.refWeight) parts.push(`poids de réf. ${String(a.refWeight).replace('.', ',')} kg`)
    const cfg = a.alertConfig
    if (a.refWeight) parts.push(`alerte si perte > ${cfg?.suddenLossPct ?? DEFAULT_ALERT_CONFIG.suddenLossPct} % (brutale) ou > ${cfg?.cumulativeLossPct ?? DEFAULT_ALERT_CONFIG.cumulativeLossPct} % (cumulée)`)
    if (a.summary) parts.push(a.summary)
    item(`${a.name} : ${parts.join(' · ')}`)
  }
  return lines
}

const SPARK = ' .:-=+*#%@'

export function sparkline(values: number[]): string {
  if (!values.length) return ''
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  return values.map((v) => SPARK[Math.min(SPARK.length - 1, Math.round(((v - min) / range) * (SPARK.length - 1)))]).join('')
}

export interface ConsultOpts {
  days: number
  contextNote: string
  fileIds: string[]
}

export function consultPdfLines(
  animal: { id: string; name: string; species: string; breed?: string; birth?: string; refWeight?: number; summary?: string; alertConfig?: { suddenLossPct?: number; cumulativeLossPct?: number } },
  d: {
    medEvents: { id: string; at: number; kind: string; motive?: string; clinic?: string; result?: string; prescription?: string; weightMeasured?: number; nextAppt?: number }[]
    measures: { id: string; at: number; kind: string; value: number; note?: string }[]
    treatments: { id: string; name: string; active: boolean; dosage?: string; notes?: string; start: number; end?: number }[]
    journals: { id: string; at: number; text: string }[]
    checks: { day: string; results: Record<string, boolean> }[]
    checkItems: { id: string; animalId: string | null; label: string; critical?: boolean }[]
    contacts: { name: string; usage: string; phone?: string; priority: number }[]
    files: { id: string; name: string; kind: string; at: number }[]
  },
  opts: ConsultOpts,
  now = Date.now()
): Line[] {
  const lines: Line[] = []
  const head = (t: string): void => {
    lines.push({ text: t, size: 15, font: 2, indent: 0, gapBefore: 20 })
  }
  const sub = (t: string): void => {
    lines.push({ text: t, size: 12, font: 2, indent: 6, gapBefore: 8 })
  }
  const item = (t: string): void => {
    lines.push({ text: `- ${t}`, size: 11, font: 1, indent: 12, gapBefore: 3 })
  }
  const dstr = (at: number): string => new Date(at).toLocaleDateString('fr-FR')
  const from = now - opts.days * DAY

  lines.push({ text: `Consultation vétérinaire — ${animal.name}`, size: 20, font: 2, indent: 0, gapBefore: 24, center: true })
  lines.push({ text: `Édité le ${dstr(now)} — Skouar Suricate (données locales)`, size: 10, font: 1, indent: 0, gapBefore: 6, center: true })

  head('Identité')
  item(`${animal.name} — ${animal.species}${animal.breed ? ` · ${animal.breed}` : ''}${animal.birth ? ` · ${ageOf(animal.birth, now)}` : ''}`)
  if (animal.refWeight) item(`poids de référence : ${String(animal.refWeight).replace('.', ',')} kg — alerte si perte > ${animal.alertConfig?.suddenLossPct ?? DEFAULT_ALERT_CONFIG.suddenLossPct} % (brutale) ou > ${animal.alertConfig?.cumulativeLossPct ?? DEFAULT_ALERT_CONFIG.cumulativeLossPct} % (cumulée)`)
  if (animal.summary) item(`particularités : ${animal.summary}`)

  head('Période et contexte')
  item(`période couverte : du ${dstr(from)} au ${dstr(now)} (${opts.days} jours)`)
  item(`note de contexte : ${opts.contextNote.trim() || '—'}`)

  head('Historique médical récent')
  const evs = d.medEvents.filter((e) => e.at >= from).sort((a, b) => b.at - a.at)
  if (!evs.length) item('Aucun événement sur la période.')
  for (const e of evs) {
    item(`${dstr(e.at)} [${e.kind}] ${e.motive ?? ''}${e.clinic ? ` — ${e.clinic}` : ''}`.trim())
    if (e.result) item(`   résultat : ${e.result}`)
    if (e.prescription) item(`   prescription : ${e.prescription}`)
    if (e.weightMeasured !== undefined) item(`   poids mesuré : ${String(e.weightMeasured).replace('.', ',')} kg`)
    if (e.nextAppt) item(`   prochain RDV : ${dstr(e.nextAppt)}`)
  }

  head('Mesures récentes et courbe')
  const ms = d.measures.filter((m) => m.at >= from).sort((a, b) => a.at - b.at)
  if (!ms.length) item('Aucune mesure sur la période.')
  for (const m of ms) {
    const ref = m.kind === 'poids' ? animal.refWeight : undefined
    const dp = ref ? deltaPct(m.value, ref) : null
    item(`${dstr(m.at)} · ${m.kind} : ${String(m.value).replace('.', ',')}${m.kind === 'poids' ? ' kg' : ''}${dp !== null ? ` (${dp > 0 ? '+' : ''}${dp.toFixed(1).replace('.', ',')} % vs réf.)` : ''}${m.note ? ` · ${m.note}` : ''}`)
  }
  const poids = ms.filter((m) => m.kind === 'poids').map((m) => m.value)
  if (poids.length >= 2) {
    item(`courbe du poids (${poids.length} points, du plus ancien au plus récent) :`)
    lines.push({ text: sparkline(poids), size: 11, font: 3, indent: 12, gapBefore: 4 })
    item(`min ${String(Math.min(...poids)).replace('.', ',')} kg — max ${String(Math.max(...poids)).replace('.', ',')} kg`)
  }

  head('Traitements en cours')
  const trs = d.treatments.filter((t) => t.active)
  if (!trs.length) item('Aucun traitement en cours.')
  for (const t of trs) item(`${t.name}${t.dosage ? ` — ${t.dosage}` : ''} (depuis le ${dstr(t.start)})${t.notes ? ` · ${t.notes}` : ''}`)

  head('Signaux observés récemment')
  const js = d.journals.filter((j) => j.at >= from).sort((a, b) => b.at - a.at)
  for (const j of js) item(`${dstr(j.at)} · ${j.text}`)
  for (const it of d.checkItems.filter((i) => i.critical)) {
    const relevant = d.checks.filter((c) => (it.animalId ? true : true))
    const s = criticalStreak(relevant, it.id, now)
    if (s >= 2) item(`point critique « ${it.label} » décoché ${s} jours de suite`)
  }
  if (!js.length) item('Aucune note de journal sur la période.')

  head('Contacts utiles')
  const cs = [...d.contacts].sort((a, b) => (a.usage === 'urgence' ? 0 : 1) - (b.usage === 'urgence' ? 0 : 1) || a.priority - b.priority)
  if (!cs.length) item('Aucun contact enregistré.')
  for (const c of cs) item(`${c.name}${c.usage === 'urgence' ? ' [URGENCE]' : ''}${c.phone ? ` — ${c.phone}` : ''}`)

  head('Pièces jointes incluses')
  const fs = d.files.filter((f) => opts.fileIds.includes(f.id))
  if (!fs.length) item('Aucune pièce jointe sélectionnée (téléchargeables depuis la timeline Santé).')
  for (const f of fs) item(`${f.kind === 'pdf' ? 'PDF' : 'image'} · ${f.name} (${dstr(f.at)})`)
  return lines
}
