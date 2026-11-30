import FnHint from './FnHint'
import { completeFn, fnPrefixAt, suggestFns } from '../fnmeta'

interface Props {
  cellKey: string | null
  text: string
  onChange: (v: string) => void
  onCommit: () => void
  onCancel: () => void
}

export default function FormulaBar(props: Props): JSX.Element {
  return (
    <div className="tl-fbar">
      <span className="tl-fx" aria-hidden="true">
        fx
      </span>
      <span className="tl-fkey">{props.cellKey ?? ''}</span>
      <input
        aria-label="Barre de formule"
        value={props.text}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            props.onCommit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            props.onCancel()
          } else if (e.key === 'Tab') {
            const items = suggestFns(fnPrefixAt(props.text))
            if (items.length) {
              e.preventDefault()
              props.onChange(completeFn(props.text, items[0].name))
            }
          }
        }}
        onBlur={props.onCommit}
        spellCheck={false}
      />
      <FnHint text={props.text} onPick={(next) => props.onChange(next)} />
    </div>
  )
}
