export const indentOf = (line: string): number => {
  const m = line.match(/^[ \t]*/)
  return m ? m[0].replace(/\t/g, '  ').length : 0
}

export function stickyLine(lines: string[], firstVisible: number): number | null {
  const f = Math.max(0, Math.min(Math.floor(firstVisible), lines.length - 1))
  if (f <= 0) return null
  const curIndent = indentOf(lines[f] ?? '')
  for (let l = f - 1; l >= 0; l--) {
    const line = lines[l]
    if (!line || line.trim() === '') continue
    const ind = indentOf(line)
    if (ind < curIndent) return l
    if (ind === 0) return l
  }
  return null
}

export function lineHeightOf(fontSize: number): number {
  return fontSize * 1.55
}

export function firstVisibleLine(scrollTop: number, fontSize: number): number {
  return Math.max(0, Math.floor(scrollTop / lineHeightOf(fontSize)))
}

export function typewriterScrollTop(caretLine: number, fontSize: number, clientHeight: number): number {
  return Math.max(0, caretLine * lineHeightOf(fontSize) - Math.floor(clientHeight * 0.4))
}
