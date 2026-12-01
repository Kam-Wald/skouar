import { useMemo, useState } from 'react'
import katex from 'katex'
import { QRCodeSVG } from 'qrcode.react'
import { plainText } from './blockEditing'
import type { Block } from './types'
import 'katex/dist/katex.min.css'

export default function AdvancedBlock({ block, siblings, update, repeat }: {
  block: Block
  siblings: Block[]
  update: (value: Partial<Block>) => void
  repeat: () => void
}) {
  const [preview, setPreview] = useState(false)
  const formula = useMemo(() => block.type === 'math'
    ? katex.renderToString(plainText(block.text), { throwOnError: false, trust: false }) : '', [block.text, block.type])
  const text = plainText(block.text)
  if (block.type === 'math') return <div>
    <input aria-label="Formule LaTeX" value={text} onChange={(e) => update({ text: e.target.value })}/>
    {text && <div dangerouslySetInnerHTML={{ __html: formula }}/>}
  </div>
  if (block.type === 'qr') return <div>
    <input aria-label="Texte du QR code" value={text} maxLength={1024} onChange={(e) => update({ text: e.target.value })}/>
    {text && text.length <= 1024 && <QRCodeSVG value={text} title="QR code"/>}
  </div>
  if (block.type === 'countdown') {
    const days = block.due ? Math.max(0, Math.ceil((new Date(block.due).getTime() - Date.now()) / 86400000)) : null
    return <label>Échéance <input type="date" value={block.due?.slice(0, 10) ?? ''} onChange={(e) => update({ due: e.target.value || null })}/>
      {days !== null && <span> · {days} j restant(s)</span>}
    </label>
  }
  if (block.type === 'progress') {
    const tasks = siblings.filter((item) => item.type === 'todo')
    const automatic = block.progress === undefined
    const value = automatic ? (tasks.length ? Math.round(tasks.filter((task) => task.done).length / tasks.length * 100) : 0) : block.progress!
    return <div>
      <label><input type="checkbox" checked={automatic} onChange={(e) => update({ progress: e.target.checked ? undefined : value })}/> Calculer à partir des tâches</label>
      <label>Progression <input type="number" min={0} max={100} disabled={automatic} value={value}
        onChange={(e) => update({ progress: Math.max(0, Math.min(100, Number(e.target.value))) })}/></label>
      <progress aria-label="Progression" value={value} max={100}/>
    </div>
  }
  const link = /^https?:\/\//i.test(block.href ?? '') ? block.href : undefined
  return <div>
    <button type="button" className="db-btn" onClick={() => setPreview(!preview)}>Configurer le bouton</button>
    {preview && <div>
      <label>Libellé <input value={text} onChange={(e) => update({ text: e.target.value })}/></label>
      <label>Lien <input type="url" value={block.href ?? ''} onChange={(e) => update({ href: e.target.value, action: undefined })}/></label>
      <label>Bloc à répéter <select value={block.action?.repeatBlockId ?? ''} onChange={(e) =>
        update({ action: e.target.value ? { repeatBlockId: e.target.value, count: 1 } : undefined, href: undefined })}>
        <option value="">Choisir un bloc</option>
        {siblings.filter((item) => item.id !== block.id).map((item) => <option key={item.id} value={item.id}>{plainText(item.text).slice(0, 48) || item.type}</option>)}
      </select></label>
      {block.action && <label>Répétitions <input type="number" min={1} max={20} value={block.action.count}
        onChange={(e) => update({ action: { ...block.action!, count: Math.max(1, Math.min(20, Math.trunc(Number(e.target.value)))) } })}/></label>}
    </div>}
    {link && <a href={link} target="_blank" rel="noreferrer">{text || 'Ouvrir le lien'}</a>}
    {block.action && <button type="button" className="db-btn" onClick={repeat}>{text || 'Répéter le bloc'}</button>}
  </div>
}
