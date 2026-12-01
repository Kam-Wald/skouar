const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const inline = (s: string): string => {
  let out = escapeHtml(s)
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
  return out
}

export function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let list: string[] | null = null
  let code: string[] | null = null
  const flushList = (): void => {
    if (list) {
      out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>`)
      list = null
    }
  }
  const flushCode = (): void => {
    if (code) {
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      code = null
    }
  }
  for (const line of lines) {
    if (line.startsWith('```')) {
      if (code) flushCode()
      else code = []
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    if (h) {
      flushList()
      const lvl = h[1].length
      out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`)
      continue
    }
    const li = /^\s*[-*+]\s+(.*)$/.exec(line)
    if (li) {
      if (!list) list = []
      list.push(li[1])
      continue
    }
    flushList()
    if (line.trim() === '') {
      out.push('')
      continue
    }
    out.push(`<p>${inline(line)}</p>`)
  }
  flushList()
  flushCode()
  return `<!doctype html><html><head><meta charset="utf-8"><title>Document</title></head><body>${out.join('\n')}</body></html>`
}

export function mdToTxt(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) =>
      l
        .replace(/^#{1,6}\s+/, '')
        .replace(/^\s*[-*+]\s+/, '• ')
        .replace(/```/g, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n'
}
