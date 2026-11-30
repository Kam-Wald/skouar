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
