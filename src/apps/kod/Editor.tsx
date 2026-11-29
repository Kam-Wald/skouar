import { useEffect, useRef, useState } from 'react'
import { highlight, langOf } from './highlight'
import { notify } from '../../shared/notify'
import type { KodNode, UiState } from './store'
import {
  cmdCase,
  cmdSortLines,
  cmdTabsSpaces,
  cmdUniqLines,
  commentTokenFor,
  duplicateLine,
  enterIndent,
  foldAll,
  foldAt,
  foldableLines,
  indentSelection,
  lnColOf,
  moveLine,
  pushHist,
  redoStep,
  toggleComment,
  typeChar,
  undoStep,
  unfoldAll,
  unfoldAt,
  wordCount,
  type Fold,
  type Sel
} from './edit'
import { stepIn } from './tabs'
import { wordAtOffset } from './definitions'
import { comboOf } from './keymap'
import { snippetStops } from './snippets'
import { plainInsert } from './edit'

interface Props {
  node: KodNode
  ui: UiState
  initialContent: string
  initialDirty: boolean
  bookmarks: number[]
  goto: { line: number; nonce: number } | null
  pendingSel: { start: number; end: number; nonce: number } | null
  external: { content: string; nonce: number } | null
  cmd: { id: string; nonce: number; body?: string } | null
  onEdit: (nodeId: string, content: string) => void
  onSave: (nodeId: string, content: string) => void
  onToggleBookmark: (nodeId: string, line: number) => void
  onGotoDef: (word: string, offset: number) => void
  keys: Record<string, string>
}

export default function Editor({ node, ui, initialContent, initialDirty, bookmarks, goto, pendingSel, external, cmd, onEdit, onSave, onToggleBookmark, onGotoDef, keys }: Props): JSX.Element {
  const [content, setContent] = useState(initialContent)
  const [folds, setFolds] = useState<Fold[]>([])
  const [dirty, setDirty] = useState(initialDirty)
  const [lnCol, setLnCol] = useState({ ln: 1, col: 1 })
  const [selLen, setSelLen] = useState(0)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const hlRef = useRef<HTMLPreElement>(null)
  const gutRef = useRef<HTMLDivElement>(null)
  const histRef = useRef<Sel[]>([])
  const futureRef = useRef<Sel[]>([])
  const stateRef = useRef<Sel>({ content: initialContent, selStart: 0, selEnd: 0 })
  const stopsRef = useRef<{ pos: number; end: number }[] | null>(null)
  const stopIdxRef = useRef(0)

  const pendingPos = useRef<number | null>(null)

  useEffect(() => {
    setContent(initialContent)
    stateRef.current = { content: initialContent, selStart: 0, selEnd: 0 }
    setFolds([])
    histRef.current = []
    futureRef.current = []
    setDirty(initialDirty)
    setLnCol({ ln: 1, col: 1 })
    setSelLen(0)
    if (goto) {
      const ls = initialContent.split('\n')
      const l = Math.min(Math.max(goto.line, 0), ls.length - 1)
      const pos = ls.slice(0, l).reduce((a, x) => a + x.length + 1, 0)
      pendingPos.current = pos
      setLnCol(lnColOf(initialContent, pos))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id])

  useEffect(() => {
    if (pendingPos.current !== null && taRef.current) {
      taRef.current.focus()
      taRef.current.setSelectionRange(pendingPos.current, pendingPos.current)
      pendingPos.current = null
    }
  })

  const jumpToLine = (line: number): void => {
    const ta = taRef.current
    if (!ta) return
    const c = ta.value
    const lines = c.split('\n')
    const l = Math.min(Math.max(line, 0), lines.length - 1)
    const pos = lines.slice(0, l).reduce((a, x) => a + x.length + 1, 0)
    ta.focus()
    ta.setSelectionRange(pos, pos)
    setLnCol(lnColOf(c, pos))
    setSelLen(0)
  }

  useEffect(() => {
    if (!goto) return
    const ls = initialContent.split('\n')
    const l = Math.min(Math.max(goto.line, 0), ls.length - 1)
    const pos = ls.slice(0, l).reduce((a, x) => a + x.length + 1, 0)
    pendingPos.current = pos
    setLnCol(lnColOf(initialContent, pos))
    setSelLen(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goto?.nonce])

  useEffect(() => {
    if (!pendingSel) return
    const ta = taRef.current
    if (!ta) return
    ta.focus()
    ta.setSelectionRange(pendingSel.start, pendingSel.end)
    setLnCol(lnColOf(ta.value, pendingSel.start))
    setSelLen(pendingSel.end - pendingSel.start)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSel?.nonce])

  useEffect(() => {
    if (!external) return
    const next: Sel = { content: external.content, selStart: 0, selEnd: 0 }
    stateRef.current = next
    setContent(next.content)
    setDirty(false)
    setLnCol(lnColOf(next.content, 0))
    setSelLen(0)
    const ta = taRef.current
    if (ta) {
      ta.value = next.content
      ta.setSelectionRange(0, 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [external?.nonce])

  useEffect(() => {
    if (!cmd) return
    const ta = taRef.current
    const cur: Sel = ta ? { content: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd } : stateRef.current
    if (cmd.id === 'foldAll') {
      const r = foldAll(cur.content, folds)
      if (r.folds.length !== folds.length) setView(r)
    } else if (cmd.id === 'unfoldAll') {
      setView(unfoldAll(cur.content, folds))
    } else if (cmd.id === 'save') {
      save()
    } else if (cmd.id === 'sortAZ') apply(cmdSortLines(cur, 1))
    else if (cmd.id === 'sortZA') apply(cmdSortLines(cur, -1))
    else if (cmd.id === 'uniq') apply(cmdUniqLines(cur))
    else if (cmd.id === 'tabs2sp') apply(cmdTabsSpaces(cur, ui.tabSize, false))
    else if (cmd.id === 'sp2tabs') apply(cmdTabsSpaces(cur, ui.tabSize, true))
    else if (cmd.id === 'upper') apply(cmdCase(cur, 'upper'))
    else if (cmd.id === 'lower') apply(cmdCase(cur, 'lower'))
    else if (cmd.id === 'cap') apply(cmdCase(cur, 'capitalize'))
    else if (cmd.id === 'snippet' && cmd.body !== undefined) {
      const { clean, stops } = snippetStops(cmd.body)
      const r = plainInsert(cur, clean)
      apply(r)
      if (stops.length) {
        const base = r.selStart - clean.length
        stopsRef.current = stops.map((s) => ({ pos: base + s.pos, end: base + s.end }))
        stopIdxRef.current = 1
        const s0 = stopsRef.current[0]
        const ta = taRef.current
        if (ta) ta.setSelectionRange(s0.pos, s0.end)
        setLnCol(lnColOf(r.content, s0.pos))
        setSelLen(s0.end - s0.pos)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd?.nonce])

  const lang = langOf(node.name)

  const apply = (next: Sel, push = true): void => {
    if (push) {
      histRef.current = pushHist(histRef.current, stateRef.current)
      futureRef.current = []
    }
    stateRef.current = next
    setContent(next.content)
    setDirty(true)
    onEdit(node.id, next.content)
    setLnCol(lnColOf(next.content, next.selStart))
    setSelLen(next.selEnd - next.selStart)
    const ta = taRef.current
    if (ta) {
      ta.value = next.content
      ta.setSelectionRange(next.selStart, next.selEnd)
    }
  }

  const setView = (r: { content: string; folds: Fold[] }): void => {
    stateRef.current = { ...stateRef.current, content: r.content }
    setContent(r.content)
    setFolds(r.folds)
    const ta = taRef.current
    if (ta) ta.value = r.content
  }

  const save = (): void => {
    const full = folds.length ? unfoldAll(content, folds).content : content
    onSave(node.id, full)
    setDirty(false)
  }

  const toggleFold = (i: number): void => {
    const foldedStarts = new Set(folds.map((f) => f.start))
    const r = foldedStarts.has(i) ? unfoldAt(content, i, folds) : foldAt(content, i, folds)
    if (r) setView(r)
  }

  const onGutterClick = (i: number): void => {
    if (foldableLines(content.split('\n')).has(i)) toggleFold(i)
    else onToggleBookmark(node.id, i)
  }

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    const ta = e.target
    histRef.current = pushHist(histRef.current, stateRef.current)
    futureRef.current = []
    const next: Sel = { content: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd }
    stateRef.current = next
    stopsRef.current = null
    setContent(ta.value)
    setDirty(true)
    onEdit(node.id, ta.value)
    setLnCol(lnColOf(ta.value, ta.selectionStart))
    setSelLen(ta.selectionEnd - ta.selectionStart)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    const ta = e.currentTarget
    const cur: Sel = { content: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd }
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (comboOf(e) === keys.gotoDef) {
      e.preventDefault()
      const w = wordAtOffset(cur.content, cur.selStart).w
      if (w) onGotoDef(w, cur.selStart)
      return
    }
    if (e.key === 'F2') {
      e.preventDefault()
      const line = lnColOf(cur.content, cur.selStart).ln - 1
      const next = stepIn(bookmarks, line, e.shiftKey ? -1 : 1)
      if (next !== null) jumpToLine(next)
      return
    }
    if (comboOf(e) === keys.save) {
      e.preventDefault()
      save()
      return
    }
    if (mod && k === 'z' && !e.shiftKey) {
      e.preventDefault()
      const r = undoStep(histRef.current, futureRef.current, cur)
      if (r) {
        histRef.current = r.hist
        futureRef.current = r.future
        apply(r.cur, false)
      }
      return
    }
    if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
      e.preventDefault()
      const r = redoStep(histRef.current, futureRef.current, cur)
      if (r) {
        histRef.current = r.hist
        futureRef.current = r.future
        apply(r.cur, false)
      }
      return
    }
    if (comboOf(e) === keys.comment) {
      e.preventDefault()
      const ct = commentTokenFor(node.name)
      if (ct) apply(toggleComment(cur, ct.tok, ct.close))
      return
    }
    if (comboOf(e) === keys.dupLine) {
      e.preventDefault()
      apply(duplicateLine(cur))
      return
    }
    if (comboOf(e) === keys.moveUp) {
      e.preventDefault()
      const r = moveLine(cur, -1)
      if (r) apply(r)
      return
    }
    if (comboOf(e) === keys.moveDown) {
      e.preventDefault()
      const r = moveLine(cur, 1)
      if (r) apply(r)
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      if (!e.shiftKey && stopsRef.current && stopIdxRef.current < stopsRef.current.length) {
        const s = stopsRef.current[stopIdxRef.current]
        stopIdxRef.current++
        ta.setSelectionRange(s.pos, s.end)
        setLnCol(lnColOf(ta.value, s.pos))
        setSelLen(s.end - s.pos)
        if (stopIdxRef.current >= stopsRef.current.length) stopsRef.current = null
        return
      }
      stopsRef.current = null
      apply(indentSelection(cur, ui.tabSize, e.shiftKey))
      return
    }
    if (e.key !== 'F2' && e.key !== 'F12') stopsRef.current = null
    if (e.key === 'Enter') {
      const r = enterIndent(cur, ui.tabSize)
      if (r) {
        e.preventDefault()
        apply(r)
      }
      return
    }
    if (!mod && !e.altKey && e.key.length === 1) {
      const r = typeChar(cur, e.key)
      if (r) {
        e.preventDefault()
        apply(r)
      }
    }
  }

  const onScroll = (): void => {
    const ta = taRef.current
    if (!ta) return
    if (hlRef.current) hlRef.current.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`
    if (gutRef.current) gutRef.current.scrollTop = ta.scrollTop
  }

  const onSelect = (): void => {
    const ta = taRef.current
    if (!ta) return
    setLnCol(lnColOf(ta.value, ta.selectionStart))
    setSelLen(ta.selectionEnd - ta.selectionStart)
  }

  const lines = content.split('\n')
  const foldable = foldableLines(lines)
  const foldedStarts = new Set(folds.map((f) => f.start))
  const words = wordCount(content)

  return (
    <section className={`kd-editor hl-${ui.hlTheme}`} style={{ fontSize: ui.fontSize }}>
      <div className="kd-editor-head">
        <span className="kd-editor-file">{node.name}</span>
        <span className="kd-editor-actions">
          <button
            type="button"
            className="kd-mini"
            aria-label="Replier tous les blocs"
            onClick={() => {
              const r = foldAll(content, folds)
              if (r.folds.length !== folds.length) {
                setView(r)
                notify(`${r.folds.length - folds.length} bloc(s) replié(s)`)
              }
            }}
          >
            ⊏
          </button>
          <button
            type="button"
            className="kd-mini"
            aria-label="Déplier tous les blocs"
            onClick={() => {
              const r = unfoldAll(content, folds)
              setView(r)
            }}
          >
            ⊐
          </button>
          <button type="button" className="kd-mini" aria-label="Enregistrer (Ctrl+S)" onClick={save}>
            💾
          </button>
        </span>
      </div>
      <div className="kd-editor-body">
        <div className="kd-gutter" ref={gutRef} aria-hidden="true">
          {lines.map((l, i) => (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              className={`kd-gline${foldable.has(i) ? ' foldable' : ''}${foldedStarts.has(i) ? ' folded' : ''}`}
              onClick={() => onGutterClick(i)}
              aria-label={`Ligne ${i + 1}${foldable.has(i) ? (foldedStarts.has(i) ? ' — bloc replié, cliquer pour déplier' : ' — cliquer pour replier le bloc') : bookmarks.includes(i) ? ' — signet posé, cliquer pour retirer' : ' — cliquer pour poser un signet'}`}
            >
              <span className="kd-garrow">{bookmarks.includes(i) ? '🔖' : foldedStarts.has(i) ? '▸' : foldable.has(i) ? '▾' : ''}</span>
              <span className="kd-gnum">{l.trim() === '' && !foldable.has(i) && !bookmarks.includes(i) ? '' : i + 1}</span>
            </button>
          ))}
        </div>
        <div className="kd-editor-wrap">
          <pre className="kd-hl" ref={hlRef} aria-hidden="true">
            <code dangerouslySetInnerHTML={{ __html: highlight(content, lang) + '\n' }} />
          </pre>
          <textarea
            ref={taRef}
            className="kd-ta"
            value={content}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onScroll={onScroll}
            onSelect={onSelect}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) {
                const ta = e.currentTarget
                const w = wordAtOffset(ta.value, ta.selectionStart).w
                if (w) {
                  e.preventDefault()
                  onGotoDef(w, ta.selectionStart)
                }
              }
            }}
            spellCheck={false}
            aria-label={`Éditeur — ${node.name}`}
            style={{ whiteSpace: ui.wrap ? 'pre-wrap' : 'pre', wordBreak: ui.wrap ? 'break-word' : 'normal' }}
          />
        </div>
      </div>
      <div className="kd-status">
        <span>
          Ln {lnCol.ln}, Col {lnCol.col}
        </span>
        <span>
          {words} mot{words > 1 ? 's' : ''}
        </span>
        <span>
          {content.length} caractère{content.length > 1 ? 's' : ''}
        </span>
        {selLen > 0 && <span>{selLen} sélectionné(s)</span>}
        {dirty && <span className="kd-dirty">● modifié</span>}
      </div>
    </section>
  )
}
