import { fnPrefixAt, suggestFns, completeFn } from '../fnmeta'

interface Props {
  text: string
  onPick: (next: string) => void
}

export default function FnHint(props: Props): JSX.Element | null {
  const items = suggestFns(fnPrefixAt(props.text))
  if (!items.length) return null
  return (
    <div className="kd-pop tl-pop tl-fnhint" role="listbox" aria-label="Fonctions suggérées">
      {items.map((f) => (
        <button
          key={f.name}
          type="button"
          role="option"
          aria-label={`Fonction ${f.name}`}
          onMouseDown={(e) => {
            e.preventDefault()
            props.onPick(completeFn(props.text, f.name))
          }}
        >
          <b>{f.name}</b> <code>{f.sig}</code> <span className="tl-muted">{f.desc}</span>
        </button>
      ))}
    </div>
  )
}
