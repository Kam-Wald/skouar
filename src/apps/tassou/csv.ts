export interface CsvTable {
  header: string[]
  rows: string[][]
}

export function parseCsv(text: string): CsvTable {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0
  const pushField = (): void => {
    row.push(field)
    field = ''
  }
  const pushRow = (): void => {
    pushField()
    rows.push(row)
    row = []
  }
  while (i < text.length) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      field += c
      i++
      continue
    }
    if (c === '"') {
      inQuotes = true
      i++
      continue
    }
    if (c === ',' || c === ';' || c === '\t') {
      const d = detectDelimiter(text)
      if (c === d) {
        pushField()
        i++
        continue
      }
      field += c
      i++
      continue
    }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      pushRow()
      i++
      continue
    }
    field += c
    i++
  }
  if (field !== '' || row.length) pushRow()
  const clean = rows.filter((r) => !(r.length === 1 && r[0] === ''))
  if (!clean.length) return { header: [], rows: [] }
  const header = clean[0]
  const width = header.length
  const body = clean.slice(1).map((r) => {
    const rr = r.slice(0, width)
    while (rr.length < width) rr.push('')
    return rr
  })
  return { header, rows: body }
}

export function detectDelimiter(text: string): string {
  const first = (text.split(/\r?\n/, 2)[0] ?? '')
  let best = ','
  let bestN = 0
  for (const d of [',', ';', '\t']) {
    const n = first.split(d).length - 1
    if (n > bestN) {
      bestN = n
      best = d
    }
  }
  return best
}

export function serializeCsv(t: CsvTable): string {
  const esc = (v: string): string => (/[,;\t"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const d = detectDelimiter(serializePreview(t))
  const lines = [t.header.map(esc).join(d), ...t.rows.map((r) => r.map(esc).join(d))]
  return lines.join('\n') + '\n'
}

const serializePreview = (t: CsvTable): string => t.header.join(',') + '\n' + t.rows.map((r) => r.join(',')).join('\n')

export function csvToJson(text: string): string {
  const t = parseCsv(text)
  const arr = t.rows.map((r) => {
    const o: Record<string, string> = {}
    t.header.forEach((h, i) => {
      o[h] = r[i] ?? ''
    })
    return o
  })
  return JSON.stringify(arr, null, 2)
}

const FORMULA_RISK = /^[=+\-@\t\r]/

export function jsonToCsv(text: string): string {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    throw new Error('JSON illisible')
  }
  if (!Array.isArray(v)) throw new Error('JSON non tabulaire : un tableau d’objets est attendu')
  if (!v.length) return ''
  const header: string[] = []
  const seen = new Set<string>()
  for (const row of v) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) throw new Error('Ligne non objet — conversion ambiguë refusée')
    for (const k of Object.keys(row)) {
      if (!seen.has(k)) {
        seen.add(k)
        header.push(k)
      }
    }
  }
  const rows: string[][] = v.map((row) => {
    const r = row as Record<string, unknown>
    return header.map((h) => {
      const val = r[h]
      if (val === null || val === undefined) return ''
      if (typeof val === 'object') throw new Error('Valeur imbriquée refusée — perte silencieuse sinon')
      let s = String(val)
      if (FORMULA_RISK.test(s)) s = `'${s}`
      return s
    })
  })
  return serializeCsv({ header, rows })
}
