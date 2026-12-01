export type StatusMode = 'somme' | 'moyenne' | 'nb'
export type SaveStatus = 'saving' | 'saved' | 'error'

interface Props {
  cellKey: string
  status: { nb: number; somme: number; moyenne: number | null }
  mode: StatusMode
  savedAt: number | null
  saveStatus?: SaveStatus
  onRetrySave?: () => void
  zoom: number
  onCycleMode: () => void
  onZoom: (d: number) => void
  onZoomReset: () => void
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
      {props.saveStatus === 'error' ? (
        <button type="button" className="tl-save tl-save-err" aria-label="Réessayer l'enregistrement" onClick={props.onRetrySave}>
          Échec de l'enregistrement — Réessayer
        </button>
      ) : props.saveStatus === 'saving' ? (
        <span className="tl-save">Enregistrement…</span>
      ) : (
        props.savedAt && <span className="tl-save">sauvegardé à {fmtTime(props.savedAt)}</span>
      )}
      <span className="tl-zoom">
        <button type="button" className="tl-statbtn" aria-label="Zoom arrière" onClick={() => props.onZoom(-0.1)}>
          −
        </button>
        <button type="button" className="tl-statbtn" aria-label="Zoom 100 %" onClick={props.onZoomReset}>
          {Math.round(props.zoom * 100)} %
        </button>
        <button type="button" className="tl-statbtn" aria-label="Zoom avant" onClick={() => props.onZoom(0.1)}>
          +
        </button>
      </span>
    </div>
  )
}
