import { uid } from '../../shared/db'
import { langOf } from './highlight'

export interface KodSnippet {
  id: string
  lang: string
  label: string
  body: string
}

export const SNIPPETS_IO_VERSION = 1

export function serializeSnippets(list: KodSnippet[]): string {
  return JSON.stringify({ version: SNIPPETS_IO_VERSION, snippets: list }, null, 2)
}

export function parseSnippets(json: string): KodSnippet[] {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('Fichier invalide : JSON illisible')
  }
  const d = data as { version?: number; snippets?: unknown }
  if (!d || typeof d !== 'object' || !Array.isArray(d.snippets)) throw new Error('Fichier invalide : champ « snippets » manquant')
  if (d.version !== SNIPPETS_IO_VERSION) throw new Error(`Version d'export non supportée (${String(d.version)})`)
  return d.snippets.map((s, i) => {
    const x = s as Record<string, unknown>
    if (typeof x?.lang !== 'string' || typeof x?.label !== 'string' || typeof x?.body !== 'string') {
      throw new Error(`Extrait n°${i + 1} invalide (lang/label/body requis)`)
    }
    return { id: typeof x.id === 'string' ? x.id : uid(), lang: x.lang, label: x.label, body: x.body }
  })
}

export function mergeSnippets(existing: KodSnippet[], incoming: KodSnippet[]): { merged: KodSnippet[]; added: number; skipped: number } {
  const key = (s: KodSnippet): string => `${s.lang}${s.label}`
  const seen = new Set(existing.map(key))
  let added = 0
  let skipped = 0
  const merged = [...existing]
  for (const s of incoming) {
    if (seen.has(key(s))) {
      skipped++
      continue
    }
    seen.add(key(s))
    merged.push({ ...s, id: uid() })
    added++
  }
  return { merged, added, skipped }
}

export interface SnippetStop {
  pos: number
  end: number
}

export function snippetStops(body: string): { clean: string; stops: SnippetStop[] } {
  const stops: SnippetStop[] = []
  let clean = ''
  let i = 0
  const re = /\$\{?(\d+)(?::([^$}]*))?\}?/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(body)) !== null) {
    clean += body.slice(last, m.index)
    const pos = clean.length
    const ph = m[2] ?? ''
    clean += ph
    stops.push({ pos, end: pos + ph.length })
    last = m.index + m[0].length
    i++
  }
  clean += body.slice(last)
  stops.sort((a, b) => a.pos - b.pos || b.end - a.end)
  return { clean, stops }
}

export function snippetsForLang(list: KodSnippet[], name: string): KodSnippet[] {
  const lang = langOf(name)
  return list.filter((s) => s.lang === lang || s.lang === '*')
}
