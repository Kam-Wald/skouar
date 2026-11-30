export interface SkridTabs {
  open: string[]
  pinned: string[]
  closed: string[]
}

export const emptyTabs = (): SkridTabs => ({ open: [], pinned: [], closed: [] })

export const tabsOf = (t?: SkridTabs | null): SkridTabs => t ?? emptyTabs()

export function openTab(t: SkridTabs, id: string): SkridTabs {
  if (t.open.includes(id)) return t
  return { ...t, open: [...t.open, id], closed: t.closed.filter((x) => x !== id) }
}

export function closeTab(t: SkridTabs, id: string): SkridTabs {
  return { ...t, open: t.open.filter((x) => x !== id), closed: [...t.closed.filter((x) => x !== id), id] }
}

export function togglePinTab(t: SkridTabs, id: string): SkridTabs {
  const pinned = t.pinned.includes(id)
  return { ...t, pinned: pinned ? t.pinned.filter((x) => x !== id) : [...t.pinned, id] }
}

export function reorderTab(t: SkridTabs, fromId: string, toId: string): SkridTabs {
  const open = t.open.filter((x) => x !== fromId)
  const i = open.indexOf(toId)
  if (i < 0) return { ...t, open: [...open, fromId] }
  open.splice(i, 0, fromId)
  return { ...t, open }
}

export function reopenTab(t: SkridTabs, id: string): SkridTabs {
  return openTab({ ...t, closed: t.closed.filter((x) => x !== id) }, id)
}

export function nextAfterClose(t: SkridTabs, closedId: string, currentId: string | null): string | null {
  const open = t.open.filter((x) => x !== closedId)
  if (!open.length) return null
  if (currentId && currentId !== closedId && open.includes(currentId)) return currentId
  const i = t.open.indexOf(closedId)
  return open[Math.min(Math.max(i, 0), open.length - 1)] ?? open[0]
}
