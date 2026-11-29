export const CLOSED_CAP = 20

export function addTab(openTabs: string[], id: string): string[] {
  return openTabs.includes(id) ? openTabs : [...openTabs, id]
}

export function closeTab(openTabs: string[], activeTab: string | null, closedTabs: string[], id: string): { openTabs: string[]; activeTab: string | null; closedTabs: string[] } {
  const next = openTabs.filter((t) => t !== id)
  const closed = [id, ...closedTabs.filter((t) => t !== id)].slice(0, CLOSED_CAP)
  let active = activeTab
  if (activeTab === id) active = next.length ? next[next.length - 1] : null
  return { openTabs: next, activeTab: active, closedTabs: closed }
}

export function reopenTab(openTabs: string[], activeTab: string | null, closedTabs: string[]): { openTabs: string[]; activeTab: string | null; closedTabs: string[] } {
  const last = closedTabs[0]
  if (!last) return { openTabs, activeTab, closedTabs }
  return { openTabs: addTab(openTabs, last), activeTab: last, closedTabs: closedTabs.slice(1) }
}

export function moveTab(openTabs: string[], id: string, targetId: string | null): string[] {
  const from = openTabs.indexOf(id)
  if (from < 0) return openTabs
  const next = openTabs.filter((t) => t !== id)
  const to = targetId ? next.indexOf(targetId) : next.length
  if (to < 0) return [...next, id]
  next.splice(to, 0, id)
  return next
}

export function closeOthers(openTabs: string[], id: string): string[] {
  return openTabs.includes(id) ? [id] : openTabs
}

export function closeRight(openTabs: string[], id: string): string[] {
  const i = openTabs.indexOf(id)
  return i < 0 ? openTabs : openTabs.slice(0, i + 1)
}

export function togglePin(pinned: string[], id: string): string[] {
  return pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id]
}

export function toggleBookmark(bookmarks: Record<string, number[]>, nodeId: string, line: number): Record<string, number[]> {
  const cur = bookmarks[nodeId] ?? []
  const next = cur.includes(line) ? cur.filter((l) => l !== line) : [...cur, line].sort((a, b) => a - b)
  const out = { ...bookmarks }
  if (next.length) out[nodeId] = next
  else delete out[nodeId]
  return out
}

export function stepBookmark(bookmarks: Record<string, number[]>, nodeId: string, curLine: number, dir: 1 | -1): number | null {
  return stepIn(bookmarks[nodeId] ?? [], curLine, dir)
}

export function stepIn(lines: number[], curLine: number, dir: 1 | -1): number | null {
  if (!lines.length) return null
  if (dir === 1) {
    const n = lines.find((l) => l > curLine)
    return n ?? lines[0]
  }
  const p = [...lines].reverse().find((l) => l < curLine)
  return p ?? lines[lines.length - 1]
}
