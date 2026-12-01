import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { onCmd } from '../../../shared/cmdbar'
import { htmlToMarkdown, standaloneHtml, stripHtml, todayKey, wordCount, wordHtml } from '../extra'
import { cleanHtml, cycleCaseText, extractToc, filterChars, fmtClock, markFindings, replaceInHtml, replaceMarks, searchBook, unmarkFindings, type FindOpts } from '../editor'
import { filterEmojis } from '../emoji'
import { chartDataToCsv, chartDivHtml, csvToChartData, DEFAULT_CHART_TABLE, parseChartDiv, tableToChartData, type SkridChart } from '../charts'
import { resolvePageTokens } from '../pagination'
import type { ChartType } from '../../taol/logic'
import PagePreview from '../parts/PagePreview'
import { uid } from '../store'
import { loadVersions, pushVersion, savePreRestore, type SkridDoc, type SkridState } from '../store'
import { exportChapterPdf, pdfOptsFromState } from '../pdf'
import { diffTokens, PRE_RESTORE_LABEL, type SkridVersion } from '../versions'
import { importFile, type ImportResult } from '../import'
import Ribbon from '../parts/Ribbon'
import FicheForm from '../parts/FicheForm'
import PdfOptions from '../parts/PdfOptions'
import DocTabs from '../parts/DocTabs'
import type { SkridTabs } from '../tabs'

export interface EditorApi {
  fmt: (cmd: string, value?: string) => void
  applyLineHeight: (lh: string) => void
  setFontSizePx: (px: number) => void
  toggleTaskList: () => void
  insertImage: () => void
  doTable: (rows: number, cols: number) => void
  doLink: (url: string) => void
  insertPageBreak: () => void
  undo: () => void
  redo: () => void
  openFind: () => void
  wordTarget: number
  setWordTarget: (n: number) => void
  wordStats: string
  exportChapter: (kind: 'html' | 'md' | 'doc' | 'pdf') => void
  openPdfOptions: () => void
  openVersions: () => void
  importDocument: () => void
  mode: 'normal' | 'focus' | 'read'
  typewriter: boolean
  toggleFocus: () => void
  toggleRead: () => void
  toggleTw: () => void
  openHelp: () => void
  addComment: () => void
  insertFootnote: () => void
  insertToc: () => void
  openChart: () => void
  openEmoji: () => void
  openChars: () => void
  setFirstLineIndent: () => void
}

interface Props {
  /** true quand la barre commune pilote la recherche (Ctrl+F) */
  cmdSearch?: boolean
  state: SkridState
  current: SkridDoc
  updateDoc: (id: string, patch: Partial<SkridDoc>) => void
  bumpDaily: (added: number) => void
  undo: () => void
  redo: () => void
  savedAt: number | null
  saveStatus: 'saving' | 'saved' | 'error'
  openDoc: (id: string) => void
  setState: (fn: (s: SkridState) => SkridState) => void
  onImport: (r: ImportResult) => void
  tabs?: SkridTabs
  dirty: Record<string, boolean>
  onCloseTab: (id: string) => void
  onPinTab: (id: string) => void
  onReorderTabs: (fromId: string, toId: string) => void
  onReopenTab: (id: string) => void
}

const chaptersOf = (st: SkridState): { id: string; title: string; content: string }[] =>
  st.docs.filter((d) => d.kind !== 'fiche' && d.kind !== 'memo').map((d) => ({ id: d.id, title: d.title, content: d.content }))

const downloadBlob = (blob: Blob, filename: string): void => {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    notify('Téléchargement indisponible dans cet environnement')
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export default function DocumentView({ cmdSearch, state, current, updateDoc, bumpDaily, undo, redo, savedAt, saveStatus, openDoc, setState, onImport, tabs, dirty, onCloseTab, onPinTab, onReorderTabs, onReopenTab }: Props): JSX.Element {
  const editorRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLInputElement>(null)
  const impRef = useRef<HTMLInputElement>(null)
  const findMarks = useRef<HTMLElement[]>([])
  const [collapsed, setCollapsed] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQ, setFindQ] = useState('')
  const [repl, setRepl] = useState('')
  const [findIdx, setFindIdx] = useState(0)
  const [findCount, setFindCount] = useState(0)
  const [optAa, setOptAa] = useState(false)
  const [optWord, setOptWord] = useState(false)
  const [wc, setWc] = useState(() => wordCount(current.content))
  const [pdfOptsOpen, setPdfOptsOpen] = useState(false)
  const [verOpen, setVerOpen] = useState(false)
  const [verList, setVerList] = useState<SkridVersion[]>([])
  const [verDiff, setVerDiff] = useState<SkridVersion | null>(null)
  const [scope, setScope] = useState<'page' | 'book'>('page')
  const [mode, setMode] = useState<'normal' | 'focus' | 'read'>('normal')
  const [tw, setTw] = useState(false)
  const [readSize, setReadSize] = useState(18)
  const [helpOpen, setHelpOpen] = useState(false)
  const [comNew, setComNew] = useState(false)
  const [comText, setComText] = useState('')
  const [comOpen, setComOpen] = useState<string | null>(null)
  const [menOpen, setMenOpen] = useState(false)
  const [menQ, setMenQ] = useState('')
  const [menIdx, setMenIdx] = useState(0)
  const pendingFindRef = useRef(false)
  const pendingComRef = useRef<Range | null>(null)
  const pendingInsRef = useRef<Range | null>(null)
  const [preview, setPreview] = useState(false)
  const [zoom, setZoom] = useState(() => state.zoom ?? 1)
  const [fnNew, setFnNew] = useState(false)
  const [fnText, setFnText] = useState('')
  const [chartOpen, setChartOpen] = useState(false)
  const [chartDraft, setChartDraft] = useState<{ type: ChartType; title: string; csv: string }>({ type: 'bar', title: '', csv: chartDataToCsv(tableToChartData(DEFAULT_CHART_TABLE)) })
  const chartTargetRef = useRef<HTMLElement | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [emojiQ, setEmojiQ] = useState('')
  const [charsOpen, setCharsOpen] = useState(false)
  const [charsQ, setCharsQ] = useState('')
  const [hfOpen, setHfOpen] = useState(false)
  useDismiss('skfn', fnNew, () => setFnNew(false))
  useDismiss('skchart', chartOpen, () => { setChartOpen(false); chartTargetRef.current = null })
  useDismiss('skemoji', emojiOpen, () => setEmojiOpen(false))
  useDismiss('skchars', charsOpen, () => setCharsOpen(false))
  useDismiss('skhf', hfOpen, () => setHfOpen(false))
  useDismiss('skpdf', pdfOptsOpen, () => setPdfOptsOpen(false))
  useDismiss('skhelp', helpOpen, () => setHelpOpen(false))
  useDismiss('skcom', comOpen !== null || comNew, () => {
    setComOpen(null)
    setComNew(false)
  })
  useDismiss('skmen', menOpen, () => setMenOpen(false))
  useDismiss('skver', verOpen, () => {
    setVerOpen(false)
    setVerDiff(null)
  })

  const saveContent = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const clone = el.cloneNode(true) as HTMLElement
    unmarkFindings(clone)
    const html = cleanHtml(clone.innerHTML)
    const before = wordCount(current.content)
    const after = wordCount(html)
    updateDoc(current.id, { content: html })
    if (after > before) bumpDaily(after - before)
    setWc(after)
    if (tw) {
      try {
        const r = window.getSelection()?.getRangeAt(0)?.getBoundingClientRect()
        if (r) window.scrollBy(0, r.top - window.innerHeight / 3)
      } catch {
        /* jsdom */
      }
    }
  }, [current.id, current.content, updateDoc, bumpDaily, tw])

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (pendingFindRef.current) {
      pendingFindRef.current = false
      runFind(findQ, { caseSensitive: optAa, wholeWord: optWord })
    }
    if (cleanHtml(el.innerHTML) === current.content) return
    const sel = window.getSelection()
    let offset = 0
    if (sel && sel.rangeCount > 0 && sel.anchorNode && el.contains(sel.anchorNode)) {
      const r = sel.getRangeAt(0).cloneRange()
      r.selectNodeContents(el)
      r.setEnd(sel.anchorNode, sel.anchorOffset)
      offset = r.toString().length
    }
    el.innerHTML = current.content
    setWc(wordCount(current.content))
    if (offset > 0 && sel) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let remaining = offset
      let node = walker.nextNode() as Text | null
      while (node) {
        if (remaining <= node.length) {
          const r2 = document.createRange()
          r2.setStart(node, remaining)
          r2.collapse(true)
          sel.removeAllRanges()
          sel.addRange(r2)
          break
        }
        remaining -= node.length
        node = walker.nextNode() as Text | null
      }
    }
  }, [current.id, current.content])

  const runFind = useCallback(
    (q: string, opts: FindOpts) => {
      const el = editorRef.current
      if (!el) return
      const marks = markFindings(el, q, opts)
      findMarks.current = marks
      setFindCount(marks.length)
      const idx = marks.length ? Math.min(findIdx, marks.length - 1) : 0
      setFindIdx(idx)
      marks.forEach((m, i) => m.classList.toggle('skrid-find-cur', i === idx))
      if (marks.length) marks[idx]?.scrollIntoView?.({ block: 'center' })
    },
    [findIdx]
  )

  useEffect(() => {
    if (!findOpen) return
    const t = setTimeout(() => runFind(findQ, { caseSensitive: optAa, wholeWord: optWord }), 150)
    return () => clearTimeout(t)
  }, [findQ, findOpen, optAa, optWord, runFind])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (!cmdSearch) setFindOpen(true)
      } else if (e.key === 'Escape' && findOpen) {
        closeFind()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && e.shiftKey) {
        e.preventDefault()
        void navigator.clipboard?.readText?.().then((t) => {
          if (t && document.execCommand) document.execCommand('insertText', false, t)
          saveContent()
        })
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        if (document.execCommand) document.execCommand('insertHTML', false, '<hr class="skrid-pagebreak">')
        saveContent()
      } else if (e.key === 'Escape' && mode === 'read') {
        setMode('normal')
      } else if (e.key === 'F3' && e.shiftKey) {
        e.preventDefault()
        cycleCaseSelection()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const closeFind = useCallback(() => {
    const el = editorRef.current
    if (el && el.querySelector('mark.skrid-find, mark.skrid-find-cur')) {
      unmarkFindings(el)
      saveContent()
    }
    findMarks.current = []
    setFindCount(0)
    setFindOpen(false)
  }, [saveContent])

  const fmt = (cmd: string, value?: string): void => {
    document.execCommand?.(cmd, false, value)
    saveContent()
  }

  const eachSelectedBlock = (fn: (el: HTMLElement) => void, tags = 'p,h1,h2,h3,h4,li,blockquote,div,pre,td,th'): void => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    const blocks = new Set<HTMLElement>()
    if (sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0)
      el.querySelectorAll(tags).forEach((b) => {
        if (r.intersectsNode(b)) blocks.add(b as HTMLElement)
      })
      if (!blocks.size && sel.anchorNode) {
        let n = sel.anchorNode as HTMLElement | null
        while (n && n !== el) {
          if (tags.split(',').includes(n.tagName.toLowerCase())) {
            blocks.add(n)
            break
          }
          n = n.parentElement
        }
      }
    }
    if (!blocks.size) {
      let n = (sel?.anchorNode ?? el) as HTMLElement | null
      while (n && n !== el) {
        if (tags.split(',').includes(n.tagName.toLowerCase())) {
          blocks.add(n)
          break
        }
        n = n.parentElement
      }
      if (!blocks.size && el.firstElementChild) blocks.add(el.firstElementChild as HTMLElement)
    }
    blocks.forEach(fn)
  }

  const applyLineHeight = (lh: string): void => {
    eachSelectedBlock((b) => {
      b.style.lineHeight = lh
    })
    saveContent()
  }

  const setFontSizePx = (px: number): void => {
    eachSelectedBlock((b) => {
      b.style.fontSize = `${px}px`
    })
    saveContent()
  }

  const toggleTaskList = (): void => {
    if (document.execCommand) document.execCommand('insertUnorderedList', false)
    eachSelectedBlock(
      (b) => {
        if (b.tagName === 'LI') b.classList.toggle('task')
      },
      'li'
    )
    saveContent()
  }

  const doLink = (url: string): void => {
    const u = url.trim()
    if (!u || !document.execCommand) return
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) document.execCommand('createLink', false, u)
    else document.execCommand('insertHTML', false, `<a href="${u}">${u}</a>`)
    saveContent()
    notify('Lien inséré')
  }

  const doTable = (rows: number, cols: number): void => {
    const r = Math.min(20, Math.max(1, Math.round(rows) || 1))
    const c = Math.min(10, Math.max(1, Math.round(cols) || 1))
    let html = '<table class="skrid-table"><tbody>'
    for (let i = 0; i < r; i++) {
      html += '<tr>'
      for (let j = 0; j < c; j++) html += '<td><br></td>'
      html += '</tr>'
    }
    html += '</tbody></table><p><br></p>'
    if (document.execCommand) document.execCommand('insertHTML', false, html)
    saveContent()
  }

  const onImgFile = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => {
      if (document.execCommand) document.execCommand('insertHTML', false, `<img src="${String(reader.result)}" alt="" style="max-width:100%;border-radius:10px">`)
      saveContent()
      notify('Image insérée (data-URL)')
    }
    reader.readAsDataURL(f)
  }

  const insertPageBreak = (): void => {
    if (document.execCommand) document.execCommand('insertHTML', false, '<hr class="skrid-pagebreak">')
    saveContent()
  }

  const exportChapter = (kind: 'html' | 'md' | 'doc' | 'pdf'): void => {
    const title = current.title.trim() || 'Sans titre'
    const date = todayKey()
    if (kind === 'pdf') {
      exportChapterPdf(title, state.bookTitle, current.content, pdfOptsFromState(state), current.footnotes)
      notify('Export PDF 📄')
      return
    }
    if (kind === 'md') {
      downloadBlob(new Blob([htmlToMarkdown(current.content)], { type: 'text/markdown' }), `${title}-${date}.md`)
    } else if (kind === 'doc') {
      downloadBlob(new Blob([wordHtml(title, current.content)], { type: 'application/msword' }), `${title}-${date}.doc`)
    } else {
      downloadBlob(new Blob([standaloneHtml(title, state.bookTitle, current.content)], { type: 'text/html' }), `${title}-${date}.html`)
    }
    notify(`Export ${kind.toUpperCase()} 📤`)
  }

  // Barre commune (lot 4) : recherche page/livre + exports de page commandés depuis la barre
  useEffect(() => {
    return onCmd<{ type: string; scope?: 'page' | 'book'; q?: string; kind?: 'html' | 'md' | 'doc' | 'pdf' }>('skrid', (d) => {
      if (!d) return
      if (d.type === 'search') {
        if (d.scope) setScope(d.scope)
        setFindQ(d.q ?? '')
        setFindOpen(true)
      } else if (d.type === 'export' && d.kind) {
        exportChapter(d.kind)
      }
    })
  })

  const annexes = state.docs.filter((d) => d.kind === 'fiche' || d.kind === 'memo')
  const mentionList = annexes.filter((d) => `${d.title}`.toLowerCase().includes(menQ.toLowerCase()))
  const bookHits = scope === 'book' && findQ.trim() ? searchBook(chaptersOf(state), findQ, { caseSensitive: optAa, wholeWord: optWord }) : []
  const bookTotal = bookHits.reduce((a, h) => a + h.count, 0)

  const goBookHit = (id: string): void => {
    pendingFindRef.current = true
    openDoc(id)
  }

  const doReplaceBook = (): void => {
    if (!findQ.trim()) return
    let total = 0
    for (const d of state.docs) {
      if (d.kind === 'fiche' || d.kind === 'memo') continue
      const r = replaceInHtml(d.content, findQ, repl, { caseSensitive: optAa, wholeWord: optWord })
      if (r.count > 0) {
        updateDoc(d.id, { content: r.html })
        total += r.count
      }
    }
    if (total > 0) notify(`${total} occurrence(s) remplacée(s) dans tout le livre`)
    else notify('Aucune occurrence dans le livre')
    runFind(findQ, { caseSensitive: optAa, wholeWord: optWord })
  }

  const addComment = useCallback((): void => {
    const sel = window.getSelection()
    const el = editorRef.current
    if (!sel || sel.isCollapsed || !el || !sel.rangeCount || !el.contains(sel.anchorNode)) {
      notify('Sélectionnez d’abord du texte dans la page')
      return
    }
    pendingComRef.current = sel.getRangeAt(0).cloneRange()
    setComText('')
    setComNew(true)
  }, [])

  const confirmComment = useCallback((): void => {
    const el = editorRef.current
    const range = pendingComRef.current
    if (!el || !range || !el.contains(range.startContainer)) return
    const cid = uid()
    const mark = document.createElement('mark')
    mark.className = 'skrid-comment'
    mark.setAttribute('data-cid', cid)
    mark.appendChild(range.extractContents())
    range.insertNode(mark)
    updateDoc(current.id, { comments: { ...(current.comments ?? {}), [cid]: { text: comText.trim() || '…', at: Date.now() } } })
    setComNew(false)
    saveContent()
    notify('Commentaire ajouté 💬')
  }, [current.id, current.comments, comText, updateDoc, saveContent])

  const deleteComment = useCallback(
    (cid: string): void => {
      const el = editorRef.current
      const mark = el?.querySelector(`mark.skrid-comment[data-cid="${cid}"]`)
      if (mark) mark.replaceWith(document.createTextNode(mark.textContent ?? ''))
      const comments = { ...(current.comments ?? {}) }
      delete comments[cid]
      updateDoc(current.id, { comments })
      setComOpen(null)
      saveContent()
      notify('Commentaire supprimé')
    },
    [current.id, current.comments, updateDoc, saveContent]
  )

  const onEditorClick = (e: React.MouseEvent): void => {
    const t = e.target as HTMLElement
    const com = t.closest?.('mark.skrid-comment')
    if (com) {
      setComOpen(com.getAttribute('data-cid'))
      return
    }
    const men = t.closest?.('span.skrid-mention')
    if (men) {
      const id = men.getAttribute('data-doc')
      if (id) openDoc(id)
      return
    }
    const chart = t.closest?.('.skrid-chart')
    if (chart) openChart(chart as HTMLElement)
  }

  const detectMention = (): void => {
    const sel = window.getSelection()
    const el = editorRef.current
    if (!sel || !sel.rangeCount || !el || !el.contains(sel.anchorNode)) {
      if (menOpen) setMenOpen(false)
      return
    }
    const node = sel.getRangeAt(0).startContainer
    if (node.nodeType !== Node.TEXT_NODE) {
      if (menOpen) setMenOpen(false)
      return
    }
    const before = (node.nodeValue ?? '').slice(0, sel.getRangeAt(0).startOffset)
    const m = /@([\p{L}\p{N}_]*)$/u.exec(before)
    if (m) {
      setMenQ(m[1])
      setMenOpen(true)
      setMenIdx(0)
    } else if (menOpen) setMenOpen(false)
  }

  const insertMention = (d: SkridDoc): void => {
    const sel = window.getSelection()
    const el = editorRef.current
    if (!sel || !sel.rangeCount || !el || !el.contains(sel.anchorNode)) return
    const range = sel.getRangeAt(0)
    const node = range.startContainer
    if (node.nodeType !== Node.TEXT_NODE) return
    const off = range.startOffset
    const before = (node.nodeValue ?? '').slice(0, off)
    const m = /@([\p{L}\p{N}_]*)$/u.exec(before)
    const back = m ? m[0].length : 1
    node.nodeValue = (node.nodeValue ?? '').slice(0, off - back) + (node.nodeValue ?? '').slice(off)
    range.setStart(node, off - back)
    range.collapse(true)
    const span = document.createElement('span')
    span.className = 'skrid-mention'
    span.setAttribute('data-doc', d.id)
    span.textContent = `@${d.title}`
    range.insertNode(span)
    const sp = document.createTextNode(' ')
    span.parentNode?.insertBefore(sp, span.nextSibling)
    sel.collapse(sp, 0)
    setMenOpen(false)
    saveContent()
    notify(`@${d.title} inséré`)
  }

  const caretRange = (): Range | null => {
    const sel = window.getSelection()
    const el = editorRef.current
    if (!sel || !sel.rangeCount || !el || !el.contains(sel.anchorNode)) return null
    return sel.getRangeAt(0).cloneRange()
  }

  const insertAtCaret = (node: Node): boolean => {
    const range = pendingInsRef.current ?? caretRange()
    if (!range) return false
    range.deleteContents()
    range.insertNode(node)
    const after = document.createTextNode(' ')
    node.parentNode?.insertBefore(after, node.nextSibling)
    saveContent()
    return true
  }

  const insertFootnote = useCallback((): void => {
    const el = editorRef.current
    const r = caretRange()
    if (!el || !r) {
      notify('Placez le curseur dans la page d’abord')
      return
    }
    pendingInsRef.current = r
    setFnText('')
    setFnNew(true)
  }, [])

  const confirmFootnote = useCallback((): void => {
    const el = editorRef.current
    const range = pendingInsRef.current
    if (!el || !range || !el.contains(range.startContainer)) return
    const cid = uid()
    const n = el.querySelectorAll('sup.skrid-fn').length + 1
    const sup = document.createElement('sup')
    sup.className = 'skrid-fn'
    sup.setAttribute('data-fn', cid)
    sup.textContent = String(n)
    range.deleteContents()
    range.insertNode(sup)
    updateDoc(current.id, { footnotes: { ...(current.footnotes ?? {}), [cid]: fnText.trim() || '…' } })
    setFnNew(false)
    saveContent()
    notify('Note de bas de page ajoutée ¹')
  }, [current.id, current.footnotes, fnText, updateDoc, saveContent])

  const insertToc = useCallback((): void => {
    const r = caretRange()
    if (!r) {
      notify('Placez le curseur dans la page d’abord')
      return
    }
    pendingInsRef.current = r
    const div = document.createElement('div')
    div.className = 'skrid-toc'
    div.setAttribute('data-toc', '')
    div.contentEditable = 'false'
    insertAtCaret(div)
    notify('Sommaire inséré ☰ — mis à jour automatiquement')
  }, [])

  const openChart = useCallback((target?: HTMLElement): void => {
    chartTargetRef.current = target ?? null
    const c = target ? parseChartDiv(target) : null
    setChartDraft(c ? { type: c.type, title: c.title, csv: chartDataToCsv(c.data) } : { type: 'bar', title: '', csv: chartDataToCsv(tableToChartData(DEFAULT_CHART_TABLE)) })
    pendingInsRef.current = caretRange()
    setChartOpen(true)
  }, [])

  const applyChart = useCallback((): void => {
    const data = csvToChartData(chartDraft.csv)
    const chart: SkridChart = { type: chartDraft.type, title: chartDraft.title.trim() || 'Graphique', data }
    const enc = encodeURIComponent(JSON.stringify(chart))
    const target = chartTargetRef.current
    if (target && editorRef.current?.contains(target)) {
      target.setAttribute('data-chart', enc)
      target.setAttribute('data-title', chart.title)
      saveContent()
      notify('Graphique mis à jour 📊')
    } else {
      const div = document.createElement('div')
      div.className = 'skrid-chart'
      div.contentEditable = 'false'
      div.setAttribute('data-chart', enc)
      div.setAttribute('data-title', chart.title)
      if (!insertAtCaret(div)) {
        notify('Placez le curseur dans la page d’abord')
        return
      }
      notify('Graphique inséré 📊')
    }
    setChartOpen(false)
    chartTargetRef.current = null
  }, [chartDraft, saveContent])

  const openEmoji = useCallback((): void => {
    pendingInsRef.current = caretRange()
    setEmojiQ('')
    setEmojiOpen(true)
  }, [])

  const openChars = useCallback((): void => {
    pendingInsRef.current = caretRange()
    setCharsQ('')
    setCharsOpen(true)
  }, [])

  const insertTextAtCaret = (t: string): void => {
    if (!insertAtCaret(document.createTextNode(t))) notify('Placez le curseur dans la page d’abord')
  }

  const setFirstLineIndent = (): void => {
    eachSelectedBlock((b) => {
      b.style.textIndent = b.style.textIndent ? '' : '2em'
    })
    saveContent()
  }

  const cycleCaseSelection = (): void => {
    const sel = window.getSelection()
    const el = editorRef.current
    if (!sel || sel.isCollapsed || !el || !sel.rangeCount || !el.contains(sel.anchorNode)) {
      notify('Sélectionnez du texte d’abord')
      return
    }
    const range = sel.getRangeAt(0)
    const next = cycleCaseText(range.toString())
    range.deleteContents()
    range.insertNode(document.createTextNode(next))
    saveContent()
    notify('Casse modifiée (Maj+F3)')
  }

  const onTocEntryClick = (text: string): void => {
    const el = editorRef.current
    if (!el) return
    const h = Array.from(el.querySelectorAll('h1, h2')).find((x) => (x.textContent ?? '').trim() === text)
    if (h) {
      h.scrollIntoView?.({ block: 'center' })
      h.classList.add('skrid-toc-flash')
      setTimeout(() => h.classList.remove('skrid-toc-flash'), 1200)
    }
  }

  const onWheelZoom = (e: React.WheelEvent): void => {
    if (!e.ctrlKey) return
    e.preventDefault()
    const z = Math.min(1.6, Math.max(0.8, Math.round((zoom + (e.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10))
    setZoom(z)
    setState((s2) => ({ ...s2, zoom: z }))
  }

  const openVersions = useCallback((): void => {
    setVerOpen(true)
    setVerDiff(null)
    void loadVersions(current.id).then(setVerList)
  }, [current.id])

  const snapNow = useCallback((): void => {
    void pushVersion(current.id, current.title, current.content).then(() => loadVersions(current.id).then(setVerList))
    notify('Snapshot créé 📸')
  }, [current.id, current.title, current.content])

  const restoreVersion = useCallback(
    (v: SkridVersion): void => {
      void savePreRestore(current.id, { at: Date.now(), title: current.title, content: current.content, label: PRE_RESTORE_LABEL }).then(() => {
        updateDoc(current.id, { content: v.content })
        void loadVersions(current.id).then(setVerList)
        notify('Version restaurée — snapshot « avant restauration » créé ↺')
      })
    },
    [current.id, current.title, current.content, updateDoc]
  )

  const onImportFile = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    void importFile(f)
      .then(onImport)
      .catch((err) => notify(`Import impossible : ${String(err)}`))
  }

  const fnList: { n: number; cid: string; text: string }[] = (() => {
    const holder = document.createElement('div')
    holder.innerHTML = current.content
    const out: { n: number; cid: string; text: string }[] = []
    holder.querySelectorAll('sup.skrid-fn').forEach((sp) => {
      const cid = sp.getAttribute('data-fn') ?? ''
      out.push({ n: out.length + 1, cid, text: current.footnotes?.[cid] ?? '' })
    })
    return out
  })()

  const chapters = state.docs.filter((d) => d.kind !== 'fiche' && d.kind !== 'memo')
  const chapIdx = chapters.findIndex((d) => d.id === current.id)
  const goChapter = (dir: -1 | 1): void => {
    const n = chapters[chapIdx + dir]
    if (n) openDoc(n.id)
  }

  const findGo = (dir: -1 | 1): void => {
    const marks = findMarks.current
    if (!marks.length) return
    const idx = (findIdx + dir + marks.length) % marks.length
    setFindIdx(idx)
    marks.forEach((m, i) => m.classList.toggle('skrid-find-cur', i === idx))
    marks[idx]?.scrollIntoView?.({ block: 'center' })
  }

  const doReplace = (all: boolean): void => {
    if (scope === 'book') {
      if (all) doReplaceBook()
      else notify('En mode « Tout le livre », utilisez « Tout remplacer »')
      return
    }
    const el = editorRef.current
    if (!el || !findQ.trim()) return
    const n = replaceMarks(el, repl, all, findIdx)
    if (n > 0) {
      saveContent()
      notify(all ? `${n} occurrence(s) remplacée(s)` : 'Occurrence remplacée')
    }
    runFind(findQ, { caseSensitive: optAa, wholeWord: optWord })
  }

  const api: EditorApi = {
    fmt,
    applyLineHeight,
    setFontSizePx,
    toggleTaskList,
    insertImage: () => imgRef.current?.click(),
    doTable,
    doLink,
    insertPageBreak,
    undo,
    redo,
    openFind: () => setFindOpen(true),
    wordTarget: current.wordTarget ?? 0,
    setWordTarget: (n) => updateDoc(current.id, { wordTarget: Math.max(0, Math.round(n)) }),
    wordStats: `${wc} mots · ${stripHtml(current.content).length} caractères`,
    exportChapter,
    openPdfOptions: () => setPdfOptsOpen(true),
    openVersions,
    importDocument: () => impRef.current?.click(),
    mode,
    typewriter: tw,
    toggleFocus: () => {
      setMode((m) => (m === 'focus' ? 'normal' : 'focus'))
      setTw((w) => w)
    },
    toggleRead: () => setMode((m) => (m === 'read' ? 'normal' : 'read')),
    toggleTw: () => setTw((w) => !w),
    openHelp: () => setHelpOpen(true),
    addComment,
    insertFootnote,
    insertToc,
    openChart: () => openChart(),
    openEmoji,
    openChars,
    setFirstLineIndent
  }

  if (current.kind === 'fiche') {
    return (
      <div className="skrid-doc">
        <div className="skrid-fiche-scroll">
          <FicheForm doc={current} updateDoc={updateDoc} />
        </div>
      </div>
    )
  }

  return (
    <div
      className={`skrid-doc${mode === 'focus' ? ' skrid-mode-focus' : ''}${mode === 'read' ? ' skrid-mode-read' : ''}${tw ? ' skrid-tw' : ''}`}
    >
      <DocTabs docs={state.docs} tabs={tabs} currentId={current.id} dirty={dirty} onOpen={openDoc} onClose={onCloseTab} onPin={onPinTab} onReorder={onReorderTabs} onReopen={onReopenTab} />
      <Ribbon api={api} collapsed={collapsed} onToggleCollapse={() => setCollapsed((c) => !c)} />
      <div className="skrid-chap-nav">
        <button type="button" className="skrid-mini" aria-label="Page précédente" disabled={chapIdx <= 0} onClick={() => goChapter(-1)}>
          ‹
        </button>
        <button type="button" className="skrid-mini" aria-label="Page suivante" disabled={chapIdx < 0 || chapIdx >= chapters.length - 1} onClick={() => goChapter(1)}>
          ›
        </button>
        <input
          className="skrid-doc-title-in"
          aria-label="Titre de la page"
          value={current.title}
          onChange={(e) => updateDoc(current.id, { title: e.target.value })}
        />
        <button type="button" className="skrid-mini" aria-label="Aperçu paginé (pages A4)" aria-pressed={preview} title={preview ? 'Retour à l’édition' : 'Aperçu paginé (pages A4)'} onClick={() => setPreview((p2) => !p2)}>
          {preview ? '✏️' : '📄'}
        </button>
        <button type="button" className="skrid-mini" aria-label="En-tête et pied de page" aria-expanded={hfOpen} onClick={() => setHfOpen((o) => !o)}>
          ▤
        </button>
        <button type="button" className="skrid-mini" aria-label="Aide-mémoire des raccourcis" aria-expanded={helpOpen} onClick={() => setHelpOpen((o) => !o)}>
          ?
        </button>
      </div>
      {hfOpen && (
        <div className="skrid-pop skrid-hf-pop" data-pop="skhf" role="dialog" aria-label="En-tête et pied de page">
          <h3 className="skrid-pop-title">En-tête & pied de page</h3>
          <label className="skrid-hf-lbl">
            En-tête
            <input className="skrid-input" aria-label="En-tête de page" placeholder="{titre} — {date}" value={state.pageHeader ?? ''} onChange={(e) => setState((s2) => ({ ...s2, pageHeader: e.target.value }))} />
          </label>
          <label className="skrid-hf-lbl">
            Pied de page
            <input className="skrid-input" aria-label="Pied de page" placeholder="{page} — {titre}" value={state.pageFooter ?? ''} onChange={(e) => setState((s2) => ({ ...s2, pageFooter: e.target.value }))} />
          </label>
          <p className="skrid-hint">Jetons : {'{titre}'} titre courant, {'{date}'} date du jour, {'{page}'} numéro de page.</p>
        </div>
      )}
      {helpOpen && (
        <div className="skrid-pop skrid-help-pop" data-pop="skhelp" role="dialog" aria-label="Aide-mémoire des raccourcis">
          <h3 className="skrid-pop-title">Raccourcis</h3>
          <ul className="skrid-help-list">
            <li><b>Ctrl+B / I / U</b> : gras, italique, souligné</li>
            <li><b>Ctrl+F</b> : rechercher / remplacer (page ou tout le livre)</li>
            <li><b>Ctrl+Shift+V</b> : coller sans mise en forme</li>
            <li><b>Ctrl+Entrée</b> : saut de page</li>
            <li><b>Ctrl+Z / Y</b> : annuler / rétablir (persistés)</li>
            <li><b>Double-clic</b> sur une case à cocher : la cocher</li>
            <li><b>@</b> au curseur : mentionner une fiche / un mémo</li>
            <li><b>Échap</b> : fermer les popovers, quitter le mode lecture</li>
            <li>Modes : focus 🎯, lecture 📖 (A−/A+), machine à écrire ⌨️ (onglet Écriture)</li>
          </ul>
        </div>
      )}
      {mode === 'read' && (
        <div className="skrid-read-bar">
          <button type="button" className="skrid-mini" aria-label="Diminuer la taille en lecture" onClick={() => setReadSize((n) => Math.max(12, n - 2))}>
            A−
          </button>
          <button type="button" className="skrid-mini" aria-label="Augmenter la taille en lecture" onClick={() => setReadSize((n) => Math.min(40, n + 2))}>
            A+
          </button>
          <button type="button" className="skrid-mini" aria-label="Quitter le mode lecture" onClick={() => setMode('normal')}>
            ✕ lecture
          </button>
        </div>
      )}
      {current.content.includes('skrid-toc') && !preview && (
        <div className="skrid-toc-bar" aria-label="Sommaire de la page">
          <strong>☰ Sommaire</strong>
          {extractToc(current.content).map((e, i) => (
            <button key={i} type="button" className="skrid-toc-link" style={{ paddingLeft: e.level === 2 ? 14 : 4 }} onClick={() => onTocEntryClick(e.text)}>
              {e.text}
            </button>
          ))}
        </div>
      )}
      <div className="skrid-sheet-col" onWheel={onWheelZoom} style={preview ? undefined : { zoom }}>
        <div className="skrid-ruler-h" aria-hidden>
          {Array.from({ length: 22 }, (_, i) => (
            <span key={i} className={`skrid-tick-h${i % 5 === 0 ? ' major' : ''}`} style={{ left: `${(i / 21) * 100}%` }}>
              {i % 5 === 0 ? i : ''}
            </span>
          ))}
        </div>
        <div className="skrid-sheet-row">
          <div className="skrid-ruler-v" aria-hidden>
            {Array.from({ length: 30 }, (_, i) => (
              <span key={i} className={`skrid-tick-v${i % 5 === 0 ? ' major' : ''}`} style={{ top: `${(i / 29) * 100}%` }}>
                {i % 5 === 0 ? i : ''}
              </span>
            ))}
          </div>
          <div className="skrid-sheet">
            <div
              ref={editorRef}
              className="skrid-editor"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              role="textbox"
              aria-label="Zone d’écriture"
              aria-multiline="true"
              style={mode === 'read' ? { fontSize: `${readSize}px` } : undefined}
              onInput={(e) => {
                saveContent()
                detectMention()
              }}
              onClick={onEditorClick}
              onKeyDown={(e) => {
                if (!menOpen) return
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setMenIdx((i) => Math.min(i + 1, mentionList.length - 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setMenIdx((i) => Math.max(i - 1, 0))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  const d = mentionList[Math.min(menIdx, mentionList.length - 1)]
                  if (d) insertMention(d)
                } else if (e.key === 'Escape') {
                  setMenOpen(false)
                }
              }}
              onDoubleClick={(e) => {
                const li = (e.target as HTMLElement).closest?.('li.task')
                if (li) {
                  li.classList.toggle('done')
                  saveContent()
                }
              }}
            />
          </div>
        </div>
        <div className="skrid-statusbar">
          <span>{wc} mot{wc > 1 ? 's' : ''}</span>
          {current.wordTarget ? (
            <span className={wc >= current.wordTarget ? 'ok' : ''}>
              / {current.wordTarget} 🎯
            </span>
          ) : null}
          <span className={`skrid-saved${saveStatus === 'error' ? ' skrid-saved-err' : ''}`}>
            {saveStatus === 'error' ? "échec de l'enregistrement" : saveStatus === 'saving' ? 'enregistrement…' : savedAt ? `sauvegardé à ${fmtClock(savedAt)}` : '…'}
          </span>
          <span className="skrid-hint">Ctrl+molette : zoom {Math.round(zoom * 100)}%</span>
        </div>
        {fnList.length > 0 && (
          <div className="skrid-fn-zone">
            <h4>Notes</h4>
            {fnList.map((f) => (
              <p key={f.cid}>
                <sup>[{f.n}]</sup> {f.text}
              </p>
            ))}
          </div>
        )}
      </div>
      {preview && (
        <PagePreview
          html={current.content}
          title={current.title}
          date={new Date().toLocaleDateString('fr-FR')}
          header={state.pageHeader ?? ''}
          footer={state.pageFooter ?? ''}
          notes={current.footnotes ?? {}}
          tocEntries={extractToc(current.content)}
          zoom={zoom}
          onTocClick={onTocEntryClick}
        />
      )}
      <input ref={imgRef} type="file" accept="image/*" aria-label="Fichier image à insérer" className="skrid-file-hidden" onChange={onImgFile} />
      <input ref={impRef} type="file" accept=".docx,.doc,.html,.htm" aria-label="Importer un document (.docx, .doc, .html)" className="skrid-file-hidden" onChange={onImportFile} />
      {pdfOptsOpen && <PdfOptions state={state} setState={setState} />}
      {verOpen && (
        <div className="skrid-pop skrid-ver-pop" data-pop="skver" role="dialog" aria-label="Historique des versions de la page">
          <h3 className="skrid-pop-title">Historique — {current.title}</h3>
          <div className="skrid-pop-actions">
            <button type="button" className="skrid-btn" aria-label="Créer un snapshot maintenant" onClick={snapNow}>
              📸 Snapshot maintenant
            </button>
          </div>
          {verList.length === 0 && <p className="skrid-hint">Aucune version — un snapshot auto est pris 30 s après la dernière frappe.</p>}
          <ul className="skrid-ver-list">
            {verList
              .slice()
              .reverse()
              .map((v) => (
                <li key={v.at} className="skrid-ver-item">
                  <button
                    type="button"
                    className="skrid-ver-row"
                    aria-label={`Comparer la version du ${new Date(v.at).toLocaleString('fr-FR')}`}
                    onClick={() => setVerDiff(verDiff?.at === v.at ? null : v)}
                  >
                    {new Date(v.at).toLocaleString('fr-FR')}
                    {v.label ? ` · ${v.label}` : ''}
                  </button>
                  <button
                    type="button"
                    className="skrid-mini"
                    aria-label={`Restaurer la version du ${new Date(v.at).toLocaleString('fr-FR')}`}
                    onClick={() => restoreVersion(v)}
                  >
                    ↺ Restaurer
                  </button>
                </li>
              ))}
          </ul>
          {verDiff && (
            <div className="skrid-ver-diff">
              <p className="skrid-hint">
                Comparaison version → actuelle : <mark className="skrid-diff-add">ajouts</mark>, <del className="skrid-diff-del">suppressions</del>
              </p>
              <p className="skrid-ver-diff-body">
                {diffTokens(verDiff.content, current.content).map((t, i) =>
                  t.kind === 'same' ? (
                    <span key={i}>{t.t} </span>
                  ) : t.kind === 'add' ? (
                    <mark key={i} className="skrid-diff-add">
                      {t.t}{' '}
                    </mark>
                  ) : (
                    <del key={i} className="skrid-diff-del">
                      {t.t}{' '}
                    </del>
                  )
                )}
              </p>
            </div>
          )}
          <div className="skrid-pop-actions">
            <button type="button" className="skrid-btn" onClick={() => { setVerOpen(false); setVerDiff(null) }}>
              Fermer
            </button>
          </div>
        </div>
      )}
      {findOpen && (
        <div className="skrid-find" role="dialog" aria-label="Rechercher dans la page">
          <select className="skrid-select" aria-label="Étendue de la recherche" value={scope} onChange={(e) => setScope(e.target.value as 'page' | 'book')}>
            <option value="page">Cette page</option>
            <option value="book">Tout le livre</option>
          </select>
          <input className="skrid-input" aria-label="Rechercher" autoFocus placeholder="Rechercher…" value={findQ} onChange={(e) => setFindQ(e.target.value)} />
          <input className="skrid-input" aria-label="Remplacer par" placeholder="Remplacer par…" value={repl} onChange={(e) => setRepl(e.target.value)} />
          <label className="skrid-check">
            <input type="checkbox" aria-label="Respecter la casse" checked={optAa} onChange={(e) => setOptAa(e.target.checked)} />
            Aa
          </label>
          <label className="skrid-check">
            <input type="checkbox" aria-label="Mot entier" checked={optWord} onChange={(e) => setOptWord(e.target.checked)} />
            Mot entier
          </label>
          <span className="skrid-find-count" aria-live="polite">
            {scope === 'book' ? (bookTotal > 0 ? `${bookTotal} dans le livre` : '0') : findCount > 0 ? `${Math.min(findIdx + 1, findCount)}/${findCount}` : '0'}
          </span>
          <button type="button" className="skrid-mini" aria-label="Occurrence précédente" onClick={() => findGo(-1)}>
            ↑
          </button>
          <button type="button" className="skrid-mini" aria-label="Occurrence suivante" onClick={() => findGo(1)}>
            ↓
          </button>
          <button type="button" className="skrid-btn" onClick={() => doReplace(false)}>
            Remplacer
          </button>
          <button type="button" className="skrid-btn" onClick={() => doReplace(true)}>
            Tout remplacer
          </button>
          <button type="button" className="skrid-mini" aria-label="Fermer la recherche" onClick={closeFind}>
            ✕
          </button>
        </div>
      )}
      {findOpen && scope === 'book' && findQ.trim() && (
        <div className="skrid-find-book">
          {bookHits.length === 0 && <p className="skrid-hint">Aucune occurrence dans le livre.</p>}
          {bookHits.map((h) => (
            <button key={h.id} type="button" className="skrid-find-hit" aria-label={`Ouvrir ${h.title} (${h.count} occurrence${h.count > 1 ? 's' : ''})`} onClick={() => goBookHit(h.id)}>
              {h.title} · {h.count}
            </button>
          ))}
        </div>
      )}
      {comNew && (
        <div className="skrid-pop skrid-com-pop" data-pop="skcom" role="dialog" aria-label="Nouveau commentaire">
          <h3 className="skrid-pop-title">💬 Commentaire sur la sélection</h3>
          <input className="skrid-input" aria-label="Texte du commentaire" autoFocus placeholder="Votre note…" value={comText} onChange={(e) => setComText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') confirmComment() }} />
          <div className="skrid-pop-actions">
            <button type="button" className="skrid-btn primary" aria-label="Confirmer le commentaire" onClick={confirmComment}>OK</button>
            <button type="button" className="skrid-btn" onClick={() => setComNew(false)}>Annuler</button>
          </div>
        </div>
      )}
      {comOpen && current.comments?.[comOpen] && (
        <div className="skrid-pop skrid-com-pop" data-pop="skcom" role="dialog" aria-label="Commentaire">
          <p className="skrid-com-text">{current.comments[comOpen].text}</p>
          <p className="skrid-hint">{new Date(current.comments[comOpen].at).toLocaleString('fr-FR')}</p>
          <div className="skrid-pop-actions">
            <button type="button" className="skrid-mini danger" aria-label="Supprimer le commentaire" onClick={() => deleteComment(comOpen)}>Supprimer</button>
            <button type="button" className="skrid-btn" onClick={() => setComOpen(null)}>Fermer</button>
          </div>
        </div>
      )}
      {fnNew && (
        <div className="skrid-pop skrid-com-pop" data-pop="skfn" role="dialog" aria-label="Nouvelle note de bas de page">
          <h3 className="skrid-pop-title">¹ Note de bas de page</h3>
          <input className="skrid-input" aria-label="Texte de la note de bas de page" autoFocus placeholder="La note…" value={fnText} onChange={(e) => setFnText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') confirmFootnote() }} />
          <div className="skrid-pop-actions">
            <button type="button" className="skrid-btn primary" aria-label="Confirmer la note de bas de page" onClick={confirmFootnote}>OK</button>
            <button type="button" className="skrid-btn" onClick={() => setFnNew(false)}>Annuler</button>
          </div>
        </div>
      )}
      {chartOpen && (
        <div className="skrid-pop skrid-chart-pop" data-pop="skchart" role="dialog" aria-label="Graphique">
          <h3 className="skrid-pop-title">📊 {chartTargetRef.current ? 'Modifier le graphique' : 'Insérer un graphique'}</h3>
          <div className="skrid-pdf-sel-row">
            <label>
              Type
              <select className="skrid-select" aria-label="Type de graphique" value={chartDraft.type} onChange={(e) => setChartDraft((c) => ({ ...c, type: e.target.value as ChartType }))}>
                <option value="bar">Barres</option>
                <option value="line">Courbe</option>
                <option value="pie">Camembert</option>
              </select>
            </label>
            <label>
              Titre
              <input className="skrid-input" aria-label="Titre du graphique" value={chartDraft.title} onChange={(e) => setChartDraft((c) => ({ ...c, title: e.target.value }))} />
            </label>
          </div>
          <label className="skrid-hf-lbl">
            Données (CSV « catégorie;valeur… », première ligne = noms des séries)
            <textarea className="skrid-input skrid-fiche-ta" aria-label="Données du graphique (CSV)" rows={5} value={chartDraft.csv} onChange={(e) => setChartDraft((c) => ({ ...c, csv: e.target.value }))} />
          </label>
          <div className="skrid-pop-actions">
            <button type="button" className="skrid-btn primary" aria-label={chartTargetRef.current ? 'Mettre à jour le graphique' : 'Insérer le graphique'} onClick={applyChart}>
              {chartTargetRef.current ? 'Mettre à jour' : 'Insérer'}
            </button>
            <button type="button" className="skrid-btn" onClick={() => { setChartOpen(false); chartTargetRef.current = null }}>Annuler</button>
          </div>
        </div>
      )}
      {emojiOpen && (
        <div className="skrid-pop skrid-emoji-pop" data-pop="skemoji" role="dialog" aria-label="Choisir un émoji">
          <h3 className="skrid-pop-title">🙂 Émojis</h3>
          <input className="skrid-input" aria-label="Rechercher un émoji (catégorie)" placeholder="Catégorie… (ex. smileys)" value={emojiQ} onChange={(e) => setEmojiQ(e.target.value)} />
          <div className="skrid-emoji-grid">
            {filterEmojis(emojiQ).map((x, i) => (
              <button key={i} type="button" className="skrid-emoji-btn" aria-label={`Insérer l’émoji ${x.e} (${x.cat})`} title={x.cat} onClick={() => { insertTextAtCaret(x.e); setEmojiOpen(false) }}>
                {x.e}
              </button>
            ))}
          </div>
        </div>
      )}
      {charsOpen && (
        <div className="skrid-pop skrid-emoji-pop" data-pop="skchars" role="dialog" aria-label="Caractères spéciaux français">
          <h3 className="skrid-pop-title">Ω Caractères spéciaux</h3>
          <input className="skrid-input" aria-label="Rechercher un caractère spécial" placeholder="Rechercher… (ex. guillemet, euro)" value={charsQ} onChange={(e) => setCharsQ(e.target.value)} />
          <div className="skrid-emoji-grid">
            {filterChars(charsQ).map((x) => (
              <button key={x.c} type="button" className="skrid-emoji-btn" aria-label={`Insérer ${x.label}`} title={x.label} onClick={() => { insertTextAtCaret(x.c); setCharsOpen(false) }}>
                {x.c}
              </button>
            ))}
          </div>
        </div>
      )}
      {menOpen && (
        <div className="skrid-pop skrid-men-pop" data-pop="skmen" role="dialog" aria-label="Mentionner une fiche ou un mémo">
          <h3 className="skrid-pop-title">@ Mentionner</h3>
          {mentionList.length === 0 && <p className="skrid-hint">Aucune fiche ni mémo correspondant.</p>}
          <ul className="skrid-ver-list">
            {mentionList.map((d, i) => (
              <li key={d.id}>
                <button
                  type="button"
                  className={`skrid-ver-row${i === menIdx ? ' active' : ''}`}
                  aria-label={`Mentionner ${d.title}`}
                  onMouseEnter={() => setMenIdx(i)}
                  onClick={() => insertMention(d)}
                >
                  {d.kind === 'memo' ? '📝' : '🗂️'} {d.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
