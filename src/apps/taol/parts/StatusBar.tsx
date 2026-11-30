export type StatusMode = 'somme' | 'moyenne' | 'nb'

interface Props {
  cellKey: string
  status: { nb: number; somme: number; moyenne: number | null }
  mode: StatusMode
  savedAt: number | null
  onCycleMode: () => void
}

const fmtTime = (t: number): string => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export default function StatusBar(props: Props): JSX.Element {
  const { status, mode } = props
  const val = mode === 'somme' ? status.somme : mode === 'moyenne' ? status.moyenne : status.nb
  return (
    <div className="tl-status">
      <span>Cellule {props.cellKey || '—'}</span>
      {status.nb > 0 && (
        <button type="button" className="tl-statbtn" aria-label="Changer l’indicateur de sélection" onClick={props.onCycleMode}>
          {mode === 'somme' ? `Somme : ${val}` : mode === 'moyenne' ? `Moyenne : ${val === null ? '—' : val}` : `Nb : ${val}`}
        </button>
      )}
      {props.savedAt && <span>sauvegardé à {fmtTime(props.savedAt)}</span>}
    </div>
  )
}
