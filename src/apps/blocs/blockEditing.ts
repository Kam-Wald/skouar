import { uid } from '../../shared/db'
import type { Block, BlockType } from './types'

export function plainText(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html.replace(/<br\s*\/?\s*>/gi, '\n')
  return (template.content.textContent ?? '').replace(/\u00a0/g, ' ')
}

export function textHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br>')
}

export function makeBlock(type: BlockType): Block {
  const block: Block = { id: uid(), type, text: '' }
  if (type === 'toggle') block.children = []
  if (type === 'columns') {
    block.cols = 2
    block.children = [makeBlock('column'), makeBlock('column')]
  }
  if (type === 'column') block.children = [makeBlock('paragraph')]
  if (type === 'table') block.table = [['', ''], ['', '']]
  if (type === 'database') block.db = { id: uid(), title: 'Nouvelle base', columns: [], rows: [] }
  return block
}

export function convertBlock(block: Block, type: BlockType): Block {
  return { ...makeBlock(type), ...block, type }
}

export function moveBlocks(blocks: Block[], ids: ReadonlySet<string>, before: string | null): Block[] {
  if (before && ids.has(before)) return blocks
  const moving = blocks.filter((block) => ids.has(block.id))
  const rest = blocks.filter((block) => !ids.has(block.id))
  const destination = before ? rest.findIndex((block) => block.id === before) : rest.length
  if (destination < 0) return blocks
  return [...rest.slice(0, destination), ...moving, ...rest.slice(destination)]
}

export function patchTree(blocks: Block[], id: string, patch: Partial<Block>): Block[] {
  let changed = false
  const next = blocks.map((block) => {
    if (block.id === id) {
      changed = true
      return { ...block, ...patch }
    }
    const children = block.children?.length ? patchTree(block.children, id, patch) : block.children
    if (children === block.children) return block
    changed = true
    return { ...block, children }
  })
  return changed ? next : blocks
}

export function cloneBlocks(blocks: Block[]): Block[] {
  const cloned = structuredClone(blocks)
  const ids = new Map<string, string>()
  const databaseIds = new Map<string, string>()
  const visit = (items: Block[]): void => {
    for (const block of items) {
      const id = uid()
      ids.set(block.id, id)
      block.id = id
      if (block.db) {
        const dbId = uid()
        databaseIds.set(block.db.id, dbId)
        block.db.id = dbId
      }
      if (block.children) visit(block.children)
    }
  }
  const relink = (items: Block[]): void => {
    for (const item of items) {
      if (item.action) item.action.repeatBlockId = ids.get(item.action.repeatBlockId) ?? item.action.repeatBlockId
      if (item.db) for (const column of item.db.columns) {
        if (column.relationDbId) column.relationDbId = databaseIds.get(column.relationDbId) ?? column.relationDbId
      }
      if (item.children) relink(item.children)
    }
  }
  visit(cloned)
  relink(cloned)
  return cloned
}
