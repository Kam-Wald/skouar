import ColorSwatches from '../../../shared/ColorSwatches'
import { EMBEDDED_FONTS, SYSTEM_FONTS } from '../../../shared/fonts'
import type { BorderSpec, CellStyle, NumFmt, StylePatch } from '../logic'

interface Props {
  style: CellStyle | undefined
  onFmt: (patch: StylePatch) => void
  onComment: () => void
  onSpark: () => void
  onMerge: () => void
  onUnmerge: () => void
  canMerge: boolean
  mergedHere: boolean
  onCf: () => void
  borderCfg: BorderSpec
  onBorderCfg: (b: BorderSpec) => void
  onBorders: (mode: 'all' | 'outer' | 'none') => void
  onQuick: () => void
}

export default function FormatBar(props: Props): JSX.Element {
  const { style, onFmt, borderCfg } = props
  return (
    <div className="tl-fmtbar" role="toolbar" aria-label="Mise en forme de la sélection">
      <select
        className="tl-select tl-font"
        aria-label="Police de la sélection"
        value={style?.fontFamily ?? ''}
        onChange={(e) => onFmt({ fontFamily: e.target.value === '' ? null : e.target.value })}
      >
        <option value="">Police par défaut</option>
        <optgroup label="Polices intégrées">
          {EMBEDDED_FONTS.map((f) => (
            <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
              {f.label}
            </option>
          ))}
        </optgroup>
        <optgroup label="Polices du système">
          {SYSTEM_FONTS.map((f) => (
            <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
              {f.label}
            </option>
          ))}
        </optgroup>
      </select>
      <input
        type="number"
        className="tl-size"
        aria-label="Taille de police de la sélection"
        min={8}
        max={72}
        placeholder="13"
        value={style?.fontSize ?? ''}
        onChange={(e) => onFmt({ fontSize: e.target.value === '' ? null : Number(e.target.value) })}
      />
      <span className="tl-sep" />
      <button type="button" className={`tl-tgl${style?.bold ? ' on' : ''}`} aria-label="Gras" aria-pressed={!!style?.bold} onClick={() => onFmt({ bold: !style?.bold })}>
        B
      </button>
      <button type="button" className={`tl-tgl${style?.italic ? ' on' : ''}`} aria-label="Italique" aria-pressed={!!style?.italic} onClick={() => onFmt({ italic: !style?.italic })}>
        <i>I</i>
      </button>
      <button type="button" className={`tl-tgl${style?.underline ? ' on' : ''}`} aria-label="Souligné" aria-pressed={!!style?.underline} onClick={() => onFmt({ underline: !style?.underline })}>
        <u>U</u>
      </button>
      <span className="tl-sep" />
      <span className="tl-color-label" aria-hidden="true">
        A
      </span>
      <ColorSwatches value={style?.color ?? '#000000'} onChange={(c) => onFmt({ color: c })} title="Couleur du texte" />
      <button type="button" className="tl-mini" aria-label="Effacer la couleur du texte" onClick={() => onFmt({ color: null })}>
        ×
      </button>
      <span className="tl-color-label" aria-hidden="true">
        Fond
      </span>
      <ColorSwatches value={style?.bg ?? '#ffffff'} onChange={(c) => onFmt({ bg: c })} title="Couleur de fond" />
      <button type="button" className="tl-mini" aria-label="Effacer la couleur de fond" onClick={() => onFmt({ bg: null })}>
        ×
      </button>
      <span className="tl-sep" />
      {(['left', 'center', 'right'] as const).map((a) => (
        <button
          key={a}
          type="button"
          className={`tl-tgl${style?.align === a ? ' on' : ''}`}
          aria-label={a === 'left' ? 'Aligner à gauche' : a === 'center' ? 'Aligner au centre' : 'Aligner à droite'}
          aria-pressed={style?.align === a}
          onClick={() => onFmt({ align: style?.align === a ? null : a })}
        >
          {a === 'left' ? '⇤' : a === 'center' ? '⇔' : '⇥'}
        </button>
      ))}
      <span className="tl-sep" />
      <select
        className="tl-select"
        aria-label="Format de nombre"
        value={style?.numFmt ?? 'general'}
        onChange={(e) => {
          const v = e.target.value as NumFmt
          onFmt({ numFmt: v === 'general' ? null : v })
        }}
      >
        <option value="general">Général</option>
        <option value="number">Nombre (1,50)</option>
        <option value="integer">Entier</option>
        <option value="percent">Pourcentage (50 %)</option>
        <option value="euro">Euro (1,50 €)</option>
        <option value="date">Date (JJ/MM/AAAA)</option>
        <option value="time">Heure (HH:MM)</option>
        <option value="text">Texte</option>
      </select>
      <input
        type="number"
        className="tl-size"
        aria-label="Nombre de décimales"
        min={0}
        max={10}
        placeholder="2"
        value={style?.decimals ?? ''}
        onChange={(e) => onFmt({ decimals: e.target.value === '' ? null : Number(e.target.value) })}
      />
      <span className="tl-sep" />
      <select
        className="tl-select"
        aria-label="Style de bordure"
        value={`${borderCfg.w}|${borderCfg.style ?? 'solid'}`}
        onChange={(e) => {
          const [w, st] = e.target.value.split('|')
          props.onBorderCfg({ ...borderCfg, w: Number(w), style: st as BorderSpec['style'] })
        }}
      >
        <option value="1|solid">Bordure fine</option>
        <option value="2|solid">Bordure moyenne</option>
        <option value="3|solid">Bordure épaisse</option>
        <option value="1|dashed">Pointillée</option>
        <option value="1|dotted">Pointillée fine</option>
      </select>
      <ColorSwatches value={borderCfg.color ?? '#000000'} onChange={(c) => props.onBorderCfg({ ...borderCfg, color: c })} title="Couleur de bordure" />
      <select
        className="tl-select"
        aria-label="Appliquer des bordures"
        value=""
        onChange={(e) => {
          const m = e.target.value
          if (m) props.onBorders(m as 'all' | 'outer' | 'none')
        }}
      >
        <option value="">Bordures…</option>
        <option value="all">Toutes les bordures</option>
        <option value="outer">Contour extérieur</option>
        <option value="none">Effacer les bordures</option>
      </select>
      <span className="tl-sep" />
      <button
        type="button"
        className={`tl-tgl${style?.spark ? ' on' : ''}`}
        aria-label="Sparkline (barre proportionnelle dans la cellule)"
        aria-pressed={!!style?.spark}
        onClick={props.onSpark}
      >
        📊
      </button>
      <button type="button" className="tl-tgl" aria-label="Fusionner la sélection" disabled={!props.canMerge} onClick={props.onMerge}>
        Fusionner
      </button>
      <button type="button" className="tl-tgl" aria-label="Défusionner la cellule active" disabled={!props.mergedHere} onClick={props.onUnmerge}>
        Défusionner
      </button>
      <button type="button" className="tl-tgl" aria-label="Mise en forme conditionnelle" onClick={props.onCf}>
        Conditionnelle
      </button>
      <button type="button" className="tl-tgl" aria-label="Styles rapides" onClick={props.onQuick}>
        Styles
      </button>
      <button type="button" className="tl-tgl" aria-label="Ajouter ou modifier un commentaire" title="Commentaire de la cellule" onClick={props.onComment}>
        💬
      </button>
    </div>
  )
}
