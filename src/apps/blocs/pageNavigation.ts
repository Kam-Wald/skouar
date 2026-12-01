import { plainText } from './blockEditing'
import type { Page } from './types'

export function revealBlock(id: string, query: string): void {
  const match = document.querySelector<HTMLElement>(`[data-kn-block="${CSS.escape(id)}"]`)
  match?.scrollIntoView({ block: 'center' })
  const editor = match?.querySelector<HTMLElement>('[role="textbox"]')
  ;(editor ?? match?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  if (!editor || !query.trim()) return
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  const needle = query.trim().toLocaleLowerCase()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const index = (node.textContent ?? '').toLocaleLowerCase().indexOf(needle)
    if (index < 0) continue
    const range = document.createRange()
    range.setStart(node, index)
    range.setEnd(node, index + needle.length)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    break
  }
}

export function previewPage(page: Page): string {
  return page.blocks.slice(0, 4).map((block) => plainText(block.text)).join(' ').trim().slice(0, 240)
}
