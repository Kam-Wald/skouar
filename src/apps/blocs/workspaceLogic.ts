import { plainText, makeBlock, textHtml } from './blockEditing'
import { createColumn } from './databaseModel'
import { newPage } from './store'
import { flattenBlocks } from './tree'
import type { TemplateSpec } from './templates'
import type { Page } from './types'

export const budgetTemplate: TemplateSpec = {
  name: 'Budget par enveloppes', icon: '💶', tag: 'Organisation',
  blocks: [
    { type: 'paragraph', text: 'Définis le budget de chaque enveloppe et suis les montants engagés.' },
    { type: 'database', text: 'Enveloppes', cols: [
      { name: 'Enveloppe', type: 'text' },
      { name: 'Catégorie', type: 'select', options: ['Courant', 'Épargne', 'Projet'] },
      { name: 'Objectif', type: 'number' },
      { name: 'Engagé', type: 'number' },
      { name: 'Reste', type: 'formula' }
    ] }
  ]
}

export function instantiateTemplate(template: TemplateSpec): Page {
  const page = { ...newPage(), title: template.name, icon: template.icon, tags: [template.tag] }
  page.blocks = template.blocks.map((spec) => {
    const block = { ...makeBlock(spec.type), text: textHtml(spec.text), done: spec.done, progress: spec.progress }
    if (block.db && spec.cols) {
      block.db.title = spec.text || 'Base de données'
      block.db.columns = spec.cols.map((column) => ({ ...createColumn(column.name, column.type), options: column.options }))
      if (template === budgetTemplate) {
        const [, group, goal, used, remaining] = block.db.columns
        remaining.formula = '{Objectif} - {Engagé}'
        block.db.view = 'board'
        block.db.groupBy = group.id
        block.db.aggs = { [goal.id]: 'sum', [used.id]: 'sum', [remaining.id]: 'sum' }
      }
    }
    return block
  })
  return page
}

export function workspaceSearch(pages: Page[], query: string) {
  const q = query.trim().toLocaleLowerCase()
  if (!q) return []
  return pages.flatMap((page) => {
    const blocks = flattenBlocks(page.blocks)
    const matching = blocks.filter((block) => {
      const database = block.db ? [block.db.title, ...block.db.columns.map((column) => column.name),
        ...block.db.rows.flatMap((row) => Object.values(row.cells))].join(' ') : ''
      return `${plainText(block.text)} ${database}`.toLocaleLowerCase().includes(q)
    })
    return [
      ...(page.title.toLocaleLowerCase().includes(q) ? [{ page, blockId: null, snippet: page.title }] : []),
      ...matching.map((block) => ({ page, blockId: block.id, snippet: plainText(block.text).slice(0, 100) || block.db?.title || block.type }))
    ]
  }).slice(0, 100)
}

export function workspaceGraph(pages: Page[]) {
  const titles = new Map(pages.map((page) => [page.title.trim().toLocaleLowerCase(), page.id]))
  const ids = new Set(pages.map((page) => page.id))
  const edges = pages.flatMap((page) => {
    const outgoing = new Set<string>()
    for (const block of flattenBlocks(page.blocks)) {
      for (const id of block.wikiPageIds ?? []) if (ids.has(id)) outgoing.add(id)
      if (block.pageId && ids.has(block.pageId)) outgoing.add(block.pageId)
      for (const link of plainText(block.text).matchAll(/\[\[([^\]]+)\]\]/g)) {
        const target = titles.get(link[1].trim().toLocaleLowerCase())
        if (target) outgoing.add(target)
      }
    }
    outgoing.delete(page.id)
    return [...outgoing].map((to) => ({ from: page.id, to, label: '' }))
  })
  const nodes = pages.map((page, index) => {
    const a = 2 * Math.PI * index / pages.length - Math.PI / 2
    return { id: page.id, title: page.title, x: 400 + 265 * Math.cos(a), y: 250 + 185 * Math.sin(a) }
  })
  return { nodes, edges }
}

export function tasksDue(pages: Page[], now = Date.now()) {
  const end = now + 48 * 3600000
  return pages.flatMap((page) => flattenBlocks(page.blocks)
    .filter((block) => block.type === 'todo' && !block.done && block.due && new Date(block.due).getTime() <= end)
    .map((block) => ({ page, block, at: new Date(block.due!).getTime() })))
    .sort((a, b) => a.at - b.at)
}
