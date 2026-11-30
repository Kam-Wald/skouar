import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { htmlToMarkdown, standaloneHtml, stripHtml, todayKey, wordCount, wordHtml } from '../extra'
import { cleanHtml, fmtClock, markFindings, replaceMarks, unmarkFindings, type FindOpts } from '../editor'
import { loadVersions, pushVersion, savePreRestore, type SkridDoc, type SkridState } from '../store'
import { exportChapterPdf, pdfOptsFromState } from '../pdf'
import { diffTokens, PRE_RESTORE_LABEL, type SkridVersion } from '../versions'
import { importFile, type ImportResult } from '../import'
import Ribbon from '../parts/Ribbon'
import FicheForm from '../parts/FicheForm'
import PdfOptions from '../parts/PdfOptions'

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
}

interface Props {
  state: SkridState
  current: SkridDoc
  updateDoc: (id: string, patch: Partial<SkridDoc>) => void
  bumpDaily: (added: number) => void
  undo: () => void
  redo: () => void
  savedAt: number | null
  openDoc: (id: string) => void
  setState: (fn: (s: SkridState) => SkridState) => void
  onImport: (r: ImportResult) => void
}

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

export default function DocumentView({ state, current, updateDoc, bumpDaily, undo, redo, savedAt, openDoc, setState, onImport }: Props): JSX.Element {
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
  useDismiss('skpdf', pdfOptsOpen, () => setPdfOptsOpen(false))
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
  }, [current.id, current.content, updateDoc, bumpDaily])

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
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
        setFindOpen(true)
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
      exportChapterPdf(title, state.bookTitle, current.content, pdfOptsFromState(state))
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
    importDocument: () => impRef.current?.click()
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
    <div className="skrid-doc">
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
      </div>
      <div className="skrid-sheet-col">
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
              onInput={saveContent}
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
          <span className="skrid-saved">{savedAt ? `sauvegardé à ${fmtClock(savedAt)}` : '…'}</span>
        </div>
      </div>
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
            {findCount > 0 ? `${Math.min(findIdx + 1, findCount)}/${findCount}` : '0'}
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
    </div>
  )
}
