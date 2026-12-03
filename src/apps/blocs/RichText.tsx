import { useDismiss } from '../../shared/useDismiss'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

const textColors = ['#191919', '#374151', '#b91c1c', '#9a3412', '#854d0e', '#166534', '#1d4ed8', '#6b21a8']
const highlights = ['#fef08a', '#fed7aa', '#fecdd3', '#bbf7d0', '#bfdbfe', '#ddd6fe']
const tags = new Set(['b', 'strong', 'i', 'em', 'u', 'br', 'span', 'div', 'p'])

function safeFormat(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html
  const destination = document.createElement('div')
  const copy = (source: Node, parent: Node): void => {
    if (source.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(source.textContent ?? ''))
      return
    }
    if (!(source instanceof HTMLElement) || ['script', 'style', 'iframe'].includes(source.localName)) return
    const name = source.localName === 'font' ? 'span' : source.localName
    const next = tags.has(name) ? document.createElement(name) : parent
    if (next !== parent && next instanceof HTMLElement) {
      const color = source.style.color || source.getAttribute('color')
      if (color) next.style.color = color
      if (source.style.backgroundColor) next.style.backgroundColor = source.style.backgroundColor
      parent.appendChild(next)
    }
    for (const child of source.childNodes) copy(child, next)
  }
  for (const child of template.content.childNodes) copy(child, destination)
  return destination.innerHTML
}

export default function RichText({ html, label, change, keyDown }: {
  html: string
  label: string
  change: (html: string) => void
  keyDown: (event: KeyboardEvent<HTMLDivElement>) => void
}) {
  const editor = useRef<HTMLDivElement>(null)
  const last = useRef<string>()
  const range = useRef<Range | null>(null)
  const [toolbar, setToolbar] = useState(false)
  const toolbarKey = useId()
  useDismiss(toolbarKey, toolbar, () => setToolbar(false))
  useLayoutEffect(() => {
    if (!editor.current || last.current === html) return
    editor.current.innerHTML = safeFormat(html)
    last.current = html
  }, [html])

  const persist = () => {
    if (!editor.current) return
    const value = safeFormat(editor.current.innerHTML)
    last.current = value
    change(value)
  }

  const remember = () => {
    const selection = window.getSelection()
    if (selection?.rangeCount && !selection.isCollapsed && editor.current?.contains(selection.anchorNode) && editor.current.contains(selection.focusNode)) {
      range.current = selection.getRangeAt(0).cloneRange()
      setToolbar(true)
    } else {
      range.current = null
      setToolbar(false)
    }
  }

  const format = (command: string, value?: string) => {
    if (!range.current || !editor.current) return
    editor.current.focus()
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range.current)
    document.execCommand(command, false, value)
    persist()
    remember()
  }

  return <div data-pop={toolbarKey} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setToolbar(false)
  }}>
    <div contentEditable suppressContentEditableWarning role="textbox" aria-label={label} aria-multiline="true"
      className="kn-block" ref={editor} onInput={persist} onMouseUp={remember} onKeyUp={remember}
      onDrop={(event) => event.preventDefault()}
      onPaste={(event) => {
        event.preventDefault()
        document.execCommand('insertText', false, event.clipboardData.getData('text/plain'))
        persist()
      }}
      onKeyDown={(event) => {
        const command = ({ b: 'bold', i: 'italic', u: 'underline' } as Record<string, string>)[event.key.toLowerCase()]
        if ((event.ctrlKey || event.metaKey) && command) {
          event.preventDefault()
          document.execCommand(command)
          persist()
          remember()
        } else keyDown(event)
      }} />
    {toolbar && <div className="kn-format" role="group" aria-label="Mise en forme de la sélection">
      {([['Gras', 'bold'], ['Italique', 'italic'], ['Souligné', 'underline']] as const).map(([name, command]) =>
        <button type="button" className="db-btn" key={command} onMouseDown={(event) => event.preventDefault()} onClick={() => format(command)}>{name}</button>)}
      {textColors.map((color, index) => <button key={color} type="button" className="kn-swatch" style={{ backgroundColor: color }}
        aria-label={`Couleur de texte ${index + 1}`} onMouseDown={(event) => event.preventDefault()} onClick={() => format('foreColor', color)}/>)}
      {highlights.map((color, index) => <button key={color} type="button" className="kn-swatch" style={{ backgroundColor: color }}
        aria-label={`Surlignage ${index + 1}`} onMouseDown={(event) => event.preventDefault()} onClick={() => format('hiliteColor', color)}/>)}
    </div>}
  </div>
}
