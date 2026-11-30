export const cleanHtml = (html: string): string => {
  const d = document.createElement('div')
  d.innerHTML = html
  d.querySelectorAll('script,style').forEach((e) => e.remove())
  d.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable'))
  return d.innerHTML
}

export interface FindOpts {
  caseSensitive?: boolean
  wholeWord?: boolean
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const findRe = (q: string, opts: FindOpts = {}): RegExp => {
  const core = opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${escRe(q)}(?![\\p{L}\\p{N}_])` : escRe(q)
  return new RegExp(core, `g${opts.caseSensitive ? '' : 'i'}u`)
}

export function markFindings(el: HTMLElement, q: string, opts: FindOpts = {}): HTMLElement[] {
  unmarkFindings(el)
  const marks: HTMLElement[] = []
  const query = q.trim()
  if (!query) return marks
  const re = findRe(query, opts)
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const todo: Text[] = []
  let node = walker.nextNode() as Text | null
  while (node) {
    todo.push(node)
    node = walker.nextNode() as Text | null
  }
  for (const t of todo) {
    const text = t.nodeValue ?? ''
    re.lastIndex = 0
    let m: RegExpExecArray | null
    let last = 0
    let any = false
    const frag = document.createDocumentFragment()
    while ((m = re.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)))
      const mk = document.createElement('mark')
      mk.className = 'skrid-find'
      mk.textContent = m[0]
      frag.appendChild(mk)
      marks.push(mk)
      last = m.index + m[0].length
      any = true
      if (m[0].length === 0) re.lastIndex++
    }
    if (any) {
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)))
      t.parentNode?.replaceChild(frag, t)
    }
  }
  return marks
}

export function unmarkFindings(el: HTMLElement): void {
  el.querySelectorAll('mark.skrid-find, mark.skrid-find-cur').forEach((m) => {
    m.replaceWith(document.createTextNode(m.textContent ?? ''))
  })
  el.normalize()
}

export function replaceMarks(el: HTMLElement, repl: string, all: boolean, curIdx: number): number {
  const marks = Array.from(el.querySelectorAll('mark.skrid-find, mark.skrid-find-cur')) as HTMLElement[]
  const targets = all ? marks : curIdx >= 0 && curIdx < marks.length ? [marks[curIdx]] : []
  for (const m of targets) m.textContent = repl
  return targets.length
}

export const FONT_SIZES_PX = [10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 40, 48, 64]

export const fmtClock = (ts: number): string =>
  new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export function searchInHtml(html: string, q: string, opts: FindOpts = {}): number {
  const query = q.trim()
  if (!query) return 0
  const div = document.createElement('div')
  div.innerHTML = html
  const re = findRe(query, opts)
  let count = 0
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode() as Text | null
  while (node) {
    const text = node.nodeValue ?? ''
    re.lastIndex = 0
    while (re.exec(text)) count++
    node = walker.nextNode() as Text | null
  }
  return count
}

export function replaceInHtml(html: string, q: string, repl: string, opts: FindOpts = {}): { html: string; count: number } {
  const query = q.trim()
  if (!query) return { html, count: 0 }
  const div = document.createElement('div')
  div.innerHTML = html
  const re = findRe(query, opts)
  let count = 0
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT)
  const todo: Text[] = []
  let node = walker.nextNode() as Text | null
  while (node) {
    todo.push(node)
    node = walker.nextNode() as Text | null
  }
  for (const t of todo) {
    const text = t.nodeValue ?? ''
    re.lastIndex = 0
    if (!re.test(text)) continue
    re.lastIndex = 0
    t.nodeValue = text.replace(re, () => {
      count++
      return repl
    })
  }
  return { html: div.innerHTML, count }
}

export interface BookHit {
  id: string
  title: string
  count: number
}

export function searchBook(docs: { id: string; title: string; content: string }[], q: string, opts: FindOpts = {}): BookHit[] {
  const query = q.trim()
  if (!query) return []
  return docs
    .map((d) => ({ id: d.id, title: d.title, count: searchInHtml(d.content, query, opts) }))
    .filter((h) => h.count > 0)
}

export function cycleCaseText(s: string): string {
  if (!s) return s
  const lower = s.toLowerCase()
  const upper = s.toUpperCase()
  if (s === lower && s !== upper) return upper
  if (s === upper) return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
  return lower
}

export function extractToc(html: string): { level: number; text: string }[] {
  const div = document.createElement('div')
  div.innerHTML = html || ''
  const out: { level: number; text: string }[] = []
  div.querySelectorAll('h1, h2').forEach((h) => {
    const text = (h.textContent ?? '').trim()
    if (text) out.push({ level: Number(h.tagName[1]), text })
  })
  return out
}

export const FR_CHARS: { c: string; label: string }[] = [
  { c: '«', label: 'guillemet ouvrant «' },
  { c: '»', label: 'guillemet fermant »' },
  { c: '‹', label: 'chevron ouvrant ‹' },
  { c: '›', label: 'chevron fermant ›' },
  { c: '–', label: 'tiret demi-cadratin –' },
  { c: '—', label: 'tiret cadratin —' },
  { c: '…', label: 'points de suspension …' },
  { c: 'œ', label: 'e dans l’o œ' },
  { c: 'Œ', label: 'E dans l’O Œ' },
  { c: 'æ', label: 'ae æ' },
  { c: 'Æ', label: 'AE Æ' },
  { c: 'ç', label: 'c cédille ç' },
  { c: 'Ç', label: 'C cédille Ç' },
  { c: '€', label: 'euro €' },
  { c: '°', label: 'degré °' },
  { c: '№', label: 'numéro №' },
  { c: '±', label: 'plus ou moins ±' },
  { c: '×', label: 'multiplication ×' },
  { c: '÷', label: 'division ÷' },
  { c: '¼', label: 'un quart ¼' },
  { c: '½', label: 'un demi ½' },
  { c: '¾', label: 'trois quarts ¾' },
  { c: '†', label: 'dague †' },
  { c: '§', label: 'section §' },
  { c: '¶', label: 'paragraphe ¶' },
  { c: '→', label: 'flèche →' },
  { c: '←', label: 'flèche ←' },
  { c: '↔', label: 'flèche ↔' },
  { c: '©', label: 'copyright ©' },
  { c: '®', label: 'marque ®' },
  { c: '™', label: 'trademark ™' }
]

export function filterChars(q: string): { c: string; label: string }[] {
  const query = q.trim().toLowerCase()
  if (!query) return FR_CHARS
  return FR_CHARS.filter((x) => x.label.toLowerCase().includes(query) || x.c === q.trim())
}
