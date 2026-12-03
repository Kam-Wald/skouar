import { lazy, Suspense, useRef, useState } from 'react'
import { GripVertical } from 'lucide-react'
import BlockMenu from './BlockMenu'
import BlockMedia from './BlockMedia'
import RichText from './RichText'
import { highlightCode } from './highlight'
import { previewPage } from './pageNavigation'
import { BLOCK_TYPES } from './blockTypes'
import { cloneBlocks, convertBlock, makeBlock, moveBlocks, plainText, textHtml } from './blockEditing'
import type { DbRef } from './fields'
import type { Block, BlockType, Page } from './types'

const DatabaseView = lazy(() => import('./DatabaseView'))
const AdvancedBlock = lazy(() => import('./AdvancedBlock'))

const mediaTypes = new Set<BlockType>(['image', 'gallery', 'video', 'audio', 'pdf', 'file', 'archive'])
const textTypes = new Set<BlockType>(['paragraph', 'h1', 'h2', 'h3', 'h4', 'quote', 'callout', 'bullet', 'numbered', 'todo', 'toggle', 'code'])

function databaseRefs(pages: Page[]): DbRef[] {
  const result: DbRef[] = []
  const visit = (blocks: Block[]) => {
    for (const block of blocks) {
      if (block.db) result.push({ id: block.db.id, db: block.db })
      if (block.children) visit(block.children)
    }
  }
  for (const page of pages) visit(page.blocks)
  return result
}

export default function BlockList({ blocks, change, pages, open, onPatch, activeBlock }: {
  blocks: Block[]
  change: (blocks: Block[]) => void
  pages: Page[]
  open: (id: string) => void
  activeBlock?: string | null
  onPatch?: (id: string, patch: Partial<Block>) => void
}) {
  const [menu, setMenu] = useState<{ id: string | null; convert: boolean } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const root = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const drag = useRef<string | null>(null)
  const focus = (id: string) => requestAnimationFrame(() => {
    const row = root.current?.querySelector<HTMLElement>(`[data-kn-block="${CSS.escape(id)}"]`)
    const control = row?.querySelector<HTMLElement>('[role="textbox"]') ?? row?.querySelector<HTMLElement>('summary')
    control?.focus()
  })
  const patch = (id: string, value: Partial<Block>) => {
    if (onPatch) onPatch(id, value)
    else change(blocks.map((block) => block.id === id ? { ...block, ...value } : block))
  }

  const insert = (type: BlockType, after: string | null = null) => {
    const block = makeBlock(type)
    const position = after ? blocks.findIndex((entry) => entry.id === after) + 1 : blocks.length
    change([...blocks.slice(0, position), block, ...blocks.slice(position)])
    focus(block.id)
  }

  const showMenu = (id: string | null, convert: boolean, source: HTMLElement) => {
    opener.current = source
    setMenu({ id, convert })
  }

  const closeMenu = () => {
    setMenu(null)
    requestAnimationFrame(() => opener.current?.focus())
  }

  const indent = (ids: ReadonlySet<string>) => {
    const start = blocks.findIndex((block) => ids.has(block.id))
    const parent = blocks[start - 1]
    if (!parent || !['column', 'toggle'].includes(parent.type)) return
    const moving = blocks.filter((block) => ids.has(block.id))
    change(blocks.filter((block) => !ids.has(block.id)).map((block) =>
      block.id === parent.id ? { ...block, children: [...block.children ?? [], ...moving] } : block))
    setSelected(new Set())
    focus(parent.id)
  }

  const step = (id: string, delta: number) => {
    const index = blocks.findIndex((block) => block.id === id)
    if (index + delta < 0 || index + delta >= blocks.length) return
    change(moveBlocks(blocks, new Set([id]), blocks[index + (delta === 1 ? 2 : -1)]?.id ?? null))
  }

  const renderMenu = () => menu && <BlockMenu close={closeMenu} dismiss={() => setMenu(null)} choose={(type) => {
      const original = blocks.find((block) => block.id === menu.id)
      if (menu.convert && original) {
        patch(original.id, convertBlock(original, type))
        focus(original.id)
      } else insert(type, menu.id)
      setMenu(null)
    }}/>

  return <div className="kn-block-list" ref={root}>
    {selected.size > 0 && <div className="kn-format" role="group" aria-label="Actions sur la sélection">
      <button className="db-btn" type="button" onClick={() => change(moveBlocks(blocks, selected, blocks.find((b) => !selected.has(b.id))?.id ?? null))}>Placer en tête</button>
      <button className="db-btn" type="button" onClick={() => indent(selected)}>Indenter sous le bloc dépliant ou la colonne précédente</button>
      <button className="db-btn" type="button" onClick={() => change(blocks.flatMap((b) => selected.has(b.id) ? [b, cloneBlocks([b])[0]] : [b]))}>Dupliquer la sélection</button>
      <button className="db-btn" type="button" onClick={() => {
        change(blocks.filter((b) => !selected.has(b.id)))
        setSelected(new Set())
      }}>Supprimer la sélection</button>
    </div>}
    {blocks.map((block, index) => <section key={block.id} className={`kn-unit kn-${block.type}${block.id === activeBlock ? ' kn-target' : ''}`} data-kn-block={block.id}
      data-drop-target=""
      onDragOver={(event) => { if (drag.current) event.preventDefault() }}
      onDrop={(event) => {
        if (!drag.current) return
        event.preventDefault()
        event.stopPropagation()
        change(moveBlocks(blocks, selected.has(drag.current) ? selected : new Set([drag.current]), block.id))
        drag.current = null
      }}>
      <div className="kn-unit-tools">
        <button type="button" className="kn-block-grip" draggable aria-label={'Déplacer le bloc ' + (index + 1)}
          title="Glisser pour déplacer le bloc"
          onDragStart={(event) => {
            drag.current = block.id
            event.dataTransfer.setData('text/plain', block.id)
            event.dataTransfer.effectAllowed = 'move'
          }} onDragEnd={() => { drag.current = null }}>
          <GripVertical size={15} aria-hidden />
        </button>
        <input type="checkbox" checked={selected.has(block.id)} aria-label={`Sélectionner le bloc ${index + 1}`}
          onClick={(event) => {
            if (event.shiftKey && selected.size) {
              const anchor = blocks.findIndex((item) => selected.has(item.id))
              if (anchor >= 0) {
                event.preventDefault()
                setSelected(new Set(blocks.slice(Math.min(anchor, index), Math.max(anchor, index) + 1).map((item) => item.id)))
              }
            }
          }}
          onChange={(event) => setSelected((previous) => {
            const next = new Set(previous)
            if (event.target.checked) next.add(block.id)
            else next.delete(block.id)
            return next
          })}/>
        <details>
          <summary draggable onDragStart={(event) => {
            drag.current = block.id
            event.dataTransfer.setData('text/plain', block.id)
          }} onDragEnd={() => { drag.current = null }}>{BLOCK_TYPES.find((type) => type.type === block.type)?.title ?? 'Bloc historique'}</summary>
          <button type="button" className="db-btn" onClick={(event) => showMenu(block.id, true, event.currentTarget)}>Convertir</button>
          <button type="button" className="db-btn" onClick={() => indent(new Set([block.id]))} disabled={!['column', 'toggle'].includes(blocks[index - 1]?.type ?? '')}>Indenter</button>
          <button type="button" className="db-btn" onClick={() => step(block.id, -1)} disabled={index === 0}>Monter</button>
          <button type="button" className="db-btn" onClick={() => step(block.id, 1)} disabled={index === blocks.length - 1}>Descendre</button>
          <button type="button" className="db-btn" onClick={() => change(blocks.flatMap((b) => b.id === block.id ? [b, cloneBlocks([b])[0]] : [b]))}>Dupliquer</button>
          <button type="button" className="db-btn" onClick={() => {
            change(blocks.filter((b) => b.id !== block.id))
            if (blocks[index - 1]) focus(blocks[index - 1].id)
          }}>Supprimer</button>
        </details>
      </div>
      {textTypes.has(block.type) && <>
        {block.type === 'todo' && <div className="kn-task">
          <label><input type="checkbox" checked={Boolean(block.done)} onChange={(e) => patch(block.id, { done: e.target.checked })}/> Terminée</label>
          <label>Échéance <input type="date" value={block.due?.slice(0, 10) ?? ''} onChange={(e) => patch(block.id, { due: e.target.value || null, notified: false })}/></label>
        </div>}
        {block.type === 'code' && <label>Langage <select value={block.lang ?? 'text'} onChange={(event) => patch(block.id, { lang: event.target.value })}>
          {['text', 'js', 'ts', 'python', 'json', 'css', 'bash', 'sql'].map((lang) => <option key={lang}>{lang}</option>)}
        </select></label>}
        <RichText label={`Bloc ${index + 1}`} html={block.text} change={(text) => patch(block.id, { text })} keyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === '/' && !plainText(block.text).trim()) {
            event.preventDefault()
            showMenu(block.id, true, event.currentTarget)
          } else if (event.key === 'Enter' && !event.shiftKey && block.type !== 'code') {
            event.preventDefault()
            insert('paragraph', block.id)
          } else if (event.key === 'Backspace' && !block.children?.length && !plainText(block.text).trim() && blocks.length > 1) {
            event.preventDefault()
            change(blocks.filter((b) => b.id !== block.id))
            focus(blocks[index - 1]?.id ?? blocks[index + 1].id)
          }
        }}/>
        {(() => {
          const raw = plainText(block.text)
          const trigger = raw.match(/\[\[([^\[\]]*)$/)
          const suggestions = trigger ? pages.filter((page) => page.title.toLowerCase().includes(trigger[1].toLowerCase())).slice(0, 6) : []
          const linked = (block.wikiPageIds ?? []).flatMap((id) => pages.find((page) => page.id === id) ?? [])
          return <>
            {!!suggestions.length && <div role="group" aria-label="Suggestions de pages liées">
              {suggestions.map((page) => <button type="button" className="db-btn" key={page.id} onClick={() => {
                patch(block.id, { text: textHtml(raw.slice(0, -trigger![0].length) + `[[${page.title}]]`),
                  wikiPageIds: [...new Set([...(block.wikiPageIds ?? []), page.id])] })
                focus(block.id)
              }}>{page.title}</button>)}
            </div>}
            {linked.map((page) => <button key={page.id} className="db-btn" type="button" onClick={() => open(page.id)}>↗ {page.title}</button>)}
          </>
        })()}
        {block.type === 'code' && block.text && <pre aria-label="Aperçu du code"><code dangerouslySetInnerHTML={{ __html: highlightCode(plainText(block.text), block.lang ?? 'text') }}/></pre>}
      </>}
      {block.type === 'divider' && <hr />}
      {mediaTypes.has(block.type) && <BlockMedia block={block} update={(value) => patch(block.id, value)}/>}
      {block.type === 'columns' && <label>Colonnes <select value={block.cols ?? 2} onChange={(e) => {
        const count = Number(e.target.value)
        const children = [...block.children ?? []]
        if (count < children.length && children.slice(count).some((c) => c.children?.some((b) => plainText(b.text).trim() || b.type !== 'paragraph'))) return
        while (children.length < count) children.push(makeBlock('column'))
        patch(block.id, { cols: count, children: children.slice(0, count) })
      }}>{[2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>}
      {(block.type === 'toggle' || block.type === 'column' || block.type === 'columns') && <details open>
        <summary>{block.type === 'toggle' ? 'Blocs imbriqués' : 'Contenu'}</summary>
        <BlockList blocks={block.children ?? []} change={(children) => patch(block.id, { children })} pages={pages} open={open} onPatch={onPatch} activeBlock={activeBlock}/>
      </details>}
      {block.type === 'table' && <div className="kn-table">
        <table><tbody>{(block.table ?? []).map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>
          <input value={plainText(cell)} aria-label={`Ligne ${r + 1}, colonne ${c + 1}`} onChange={(e) =>
            patch(block.id, { table: block.table?.map((line, ri) => line.map((value, ci) => r === ri && c === ci ? textHtml(e.target.value) : value)) })}/>
        </td>)}</tr>)}</tbody></table>
        <button type="button" className="db-btn" onClick={() => patch(block.id, { table: [...block.table ?? [], Array(block.table?.[0]?.length ?? 2).fill('')] })}>Ajouter une ligne</button>
        <button type="button" className="db-btn" onClick={() => patch(block.id, { table: (block.table ?? [['']]).map((row) => [...row, '']) })}>Ajouter une colonne</button>
      </div>}
      {block.type === 'database' && block.db && <Suspense fallback={<p role="status">Chargement de la base…</p>}>
        <DatabaseView db={block.db} title={block.db.title}
          onTitle={(title) => patch(block.id, { db: { ...block.db!, title } })}
          onChange={(db) => patch(block.id, { db })}
          allDbs={databaseRefs(pages)}
          onImport={(db) => change([...blocks, { ...makeBlock('database'), db }])}/>
      </Suspense>}
      {block.type === 'embed' && <p>{/^https?:\/\//i.test(block.src ?? block.href ?? '') ? <a href={block.src || block.href} target="_blank" rel="noreferrer">Ouvrir la référence externe</a> : 'Intégration historique conservée'}</p>}
      {block.type === 'pageembed' && <>
        <select aria-label="Page liée" value={block.pageId ?? ''} onChange={(e) => patch(block.id, { pageId: e.target.value })}>
          <option value="">Choisir une page</option>{pages.map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
        </select>
        {block.pageId && (() => {
          const linked = pages.find((page) => page.id === block.pageId)
          return linked ? <><p>{previewPage(linked)}</p><button type="button" className="db-btn" onClick={() => open(linked.id)}>Ouvrir la page liée</button></> : <p>Page indisponible</p>
        })()}
      </>}
      {block.type === 'toc' && <ul aria-label="Table des matières">{blocks.filter((b) => /^h[1-4]$/.test(b.type)).map((heading) => <li key={heading.id}>
        <button className="db-btn" type="button" onClick={() => focus(heading.id)}>{plainText(heading.text) || 'Titre'}</button>
      </li>)}</ul>}
      {['math', 'qr', 'countdown', 'progress', 'button'].includes(block.type) && <Suspense fallback={<p role="status">Chargement…</p>}>
        <AdvancedBlock block={block} siblings={blocks} update={(value) => patch(block.id, value)} repeat={() => {
          const action = block.action
          const source = blocks.find((item) => item.id === action?.repeatBlockId && item.id !== block.id)
          if (source && action) change([...blocks.slice(0, index + 1), ...Array.from({ length: Math.max(1, Math.min(20, Math.trunc(action.count))) }, () => cloneBlocks([source])[0]), ...blocks.slice(index + 1)])
        }}/>
      </Suspense>}
      {menu?.id === block.id && <div className="kn-block-menu-anchor">{renderMenu()}</div>}
    </section>)}
    <button type="button" className="db-btn" onClick={(event) => showMenu(null, false, event.currentTarget)}>Ajouter un bloc</button>
    {menu && menu.id === null && <div className="kn-block-menu-anchor">{renderMenu()}</div>}
  </div>
}
