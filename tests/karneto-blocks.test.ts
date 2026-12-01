// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { BLOCK_TYPES } from '../src/apps/blocs/blockTypes'
import { convertBlock, makeBlock, moveBlocks, patchTree, plainText, textHtml } from '../src/apps/blocs/blockEditing'

it('propose trente types créables et garde les types historiques internes', () => {
  expect(new Set(BLOCK_TYPES.map(({ type }) => type)).size).toBe(30)
  expect(BLOCK_TYPES.map(({ type }) => type)).not.toContain('embed')
  expect(makeBlock('columns').children?.map((column) => column.type)).toEqual(['column', 'column'])
})

it('convertit un bloc sans perdre son identité ni ses enfants', () => {
  const block = { ...makeBlock('toggle'), text: '<b>Tâche</b>', children: [makeBlock('paragraph')] }
  const task = convertBlock(block, 'todo')
  expect(task).toMatchObject({ id: block.id, type: 'todo', text: block.text, children: block.children })
  const changed = patchTree([task], block.children[0].id, { text: 'Imbriqué' })
  expect(changed[0].children?.[0].text).toBe('Imbriqué')
  expect(block.children[0].text).toBe('')
})

it('conserve l’ordre interne des blocs déplacés et traite le texte comme du texte', () => {
  const a = makeBlock('paragraph')
  const b = makeBlock('paragraph')
  const c = makeBlock('paragraph')
  expect(moveBlocks([a, b, c], new Set([a.id, c.id]), null)).toEqual([b, a, c])
  expect(plainText(textHtml('Deux <mots> &\nlignes'))).toBe('Deux <mots> &\nlignes')
})
