import { useId, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import type { CmdExportAction } from './cmdbar'
import { useDismiss } from './useDismiss'
import { notify } from './notify'

export default function ContentExportMenu({ actions, label = 'Exporter' }: { actions: CmdExportAction[]; label?: string }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  useDismiss(id, open, (reason) => {
    setOpen(false)
    if (reason === 'escape') trigger.current?.focus()
  })
  if (!actions.length) return null
  return (
    <div className="content-export" data-pop={id}>
      <button ref={trigger} type="button" className="db-btn content-export-trigger" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <Download size={16} aria-hidden /> {label}
      </button>
      {open && <div id={id} className="content-export-panel" role="group" aria-label={label}>
        {actions.map((action) => (
          <button key={action.id} type="button" className="cmd-item" onClick={async () => {
            setOpen(false)
            trigger.current?.focus()
            try { await action.run() } catch { notify('Export impossible') }
          }}>
            <span>{action.label}</span>
            {action.hint && <span className="cmd-item-hint">{action.hint}</span>}
          </button>
        ))}
      </div>}
    </div>
  )
}
