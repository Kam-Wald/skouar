import { useEffect, useRef, useState } from 'react'
import { highlight, langOf } from './highlight'
import { notify } from '../../shared/notify'
import type { KodNode, UiState } from './store'
import {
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

interface Props {
  node: KodNode
  ui: UiState
  onSave: (nodeId: string, content: string) => void
}

export default function Editor({ node, ui, onSave }: Props): JSX.Element {
  const [content, setContent] = useState(node.content)
  const [folds, setFolds] = useState<Fold[]>([])
  const [dirty, setDirty] = useState(false)
  const [lnCol, setLnCol] = useState({ ln: 1, col: 1 })
  const [selLen, setSelLen] = useState(0)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const hlRef = useRef<HTMLPreElement>(null)
  const gutRef = useRef<HTMLDivElement>(null)
  const histRef = useRef<Sel[]>([])
  const futureRef = useRef<Sel[]>([])
  const stateRef = useRef<Sel>({ content: node.content, selStart: 0, selEnd: 0 })

  useEffect(() => {
    setContent(node.content)
    stateRef.current = { content: node.content, selStart: 0, selEnd: 0 }
    setFolds([])
    histRef.current = []
    futureRef.current = []
    setDirty(false)
    setLnCol({ ln: 1, col: 1 })
    setSelLen(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id])

  const lang = langOf(node.name)

  const apply = (next: Sel, push = true): void => {
    if (push) {
      histRef.current = pushHist(histRef.current, stateRef.current)
      futureRef.current = []
    }
    stateRef.current = next
    setContent(next.content)
    setDirty(true)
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

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    const ta = e.target
    histRef.current = pushHist(histRef.current, stateRef.current)
    futureRef.current = []
    const next: Sel = { content: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd }
    stateRef.current = next
    setContent(ta.value)
    setDirty(true)
    setLnCol(lnColOf(ta.value, ta.selectionStart))
    setSelLen(ta.selectionEnd - ta.selectionStart)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    const ta = e.currentTarget
    const cur: Sel = { content: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd }
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (mod && k === 's') {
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
    if (mod && e.key === '/') {
      e.preventDefault()
      const ct = commentTokenFor(node.name)
      if (ct) apply(toggleComment(cur, ct.tok, ct.close))
      return
    }
    if (mod && e.shiftKey && k === 'd') {
      e.preventDefault()
      apply(duplicateLine(cur))
      return
    }
    if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault()
      const r = moveLine(cur, -1)
      if (r) apply(r)
      return
    }
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault()
      const r = moveLine(cur, 1)
      if (r) apply(r)
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      apply(indentSelection(cur, ui.tabSize, e.shiftKey))
      return
    }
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
              onClick={() => toggleFold(i)}
              aria-label={`Ligne ${i + 1}${foldable.has(i) ? (foldedStarts.has(i) ? ' — bloc replié, cliquer pour déplier' : ' — cliquer pour replier le bloc') : ''}`}
            >
              <span className="kd-garrow">{foldedStarts.has(i) ? '▸' : foldable.has(i) ? '▾' : ''}</span>
              <span className="kd-gnum">{l.trim() === '' && !foldable.has(i) ? '' : i + 1}</span>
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
