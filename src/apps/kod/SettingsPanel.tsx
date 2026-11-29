import { useEffect, useState } from 'react'
import { notify } from '../../shared/notify'
import { DEFAULT_KEYMAP, KEYMAP_ACTIONS, keymapToText, parseKeymapText } from './keymap'
import { HL_THEMES } from './themes'
import type { UiState } from './store'

interface Props {
  ui: UiState
  keymap: Record<string, string>
  onPatchUi: (patch: Partial<UiState>) => void
  onSaveKeymap: (km: Record<string, string>) => void
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }): JSX.Element => (
  <label className="kd-set-row">
    <span>{label}</span>
    {children}
  </label>
)

export default function SettingsPanel({ ui, keymap, onPatchUi, onSaveKeymap }: Props): JSX.Element {
  const [kmText, setKmText] = useState('')
  const [kmErr, setKmErr] = useState('')
  useEffect(() => {
    setKmText(keymapToText(keymap))
    setKmErr('')
  }, [keymap])

  return (
    <div className="kd-settings">
      <h3>Éditeur Kod</h3>
      <Row label="Taille de police">
        <input
          aria-label="Taille de police"
          type="number"
          min={10}
          max={24}
          value={ui.fontSize}
          onChange={(e) => onPatchUi({ fontSize: Math.max(10, Math.min(24, Number(e.target.value) || 13)) })}
        />
      </Row>
      <Row label="Taille de tabulation">
        <input
          aria-label="Taille de tabulation"
          type="number"
          min={1}
          max={8}
          value={ui.tabSize}
          onChange={(e) => onPatchUi({ tabSize: Math.max(1, Math.min(8, Number(e.target.value) || 2)) })}
        />
      </Row>
      <Row label="Retour à la ligne">
        <input aria-label="Retour à la ligne" type="checkbox" checked={ui.wrap} onChange={(e) => onPatchUi({ wrap: e.target.checked })} />
      </Row>
      <Row label="Thème de coloration">
        <select aria-label="Thème de coloration" value={ui.hlTheme} onChange={(e) => onPatchUi({ hlTheme: e.target.value })}>
          {HL_THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Nettoyer les espaces de fin à l'enregistrement">
        <input
          aria-label="Nettoyer les espaces de fin à l'enregistrement"
          type="checkbox"
          checked={ui.cleanTrailing}
          onChange={(e) => onPatchUi({ cleanTrailing: e.target.checked })}
        />
      </Row>
      <Row label="Mode focus (sidebar masquée)">
        <input aria-label="Mode focus" type="checkbox" checked={ui.focus} onChange={(e) => onPatchUi({ focus: e.target.checked })} />
      </Row>
      <Row label="Minimap">
        <input aria-label="Afficher la minimap" type="checkbox" checked={ui.showMinimap} onChange={(e) => onPatchUi({ showMinimap: e.target.checked })} />
      </Row>
      <Row label="Plan des symboles">
        <input aria-label="Afficher le plan des symboles" type="checkbox" checked={ui.showPlan} onChange={(e) => onPatchUi({ showPlan: e.target.checked })} />
      </Row>
      <Row label="Aperçu (md/html/svg/images)">
        <input aria-label="Afficher l'aperçu" type="checkbox" checked={ui.showPreview} onChange={(e) => onPatchUi({ showPreview: e.target.checked })} />
        <input aria-label="Sticky scroll (ligne de contexte épinglée)" type="checkbox" checked={ui.sticky} onChange={(e) => onPatchUi({ sticky: e.target.checked })} />
        <input aria-label="Mode machine à écrire" type="checkbox" checked={ui.typewriter} onChange={(e) => onPatchUi({ typewriter: e.target.checked })} />
      </Row>
      <h4>Raccourcis clavier ({KEYMAP_ACTIONS.length} actions)</h4>
      <p className="kd-muted">Format : <code>action: C-S-F</code> (C = Ctrl/Cmd, S = Maj, A = Alt).</p>
      <textarea
        aria-label="Édition des raccourcis"
        className="kd-keymap-edit"
        rows={KEYMAP_ACTIONS.length + 1}
        value={kmText}
        onChange={(e) => setKmText(e.target.value)}
      />
      {kmErr && <p className="kd-err">{kmErr}</p>}
      <div className="kd-find-row">
        <button
          type="button"
          className="db-btn primary"
          aria-label="Appliquer les raccourcis"
          onClick={() => {
            const parsed = parseKeymapText(kmText)
            const merged = { ...DEFAULT_KEYMAP, ...keymap, ...parsed }
            onSaveKeymap(merged)
            setKmErr('')
            notify('Raccourcis appliqués')
          }}
        >
          Appliquer
        </button>
        <button
          type="button"
          className="unvez-btn"
          aria-label="Rétablir les raccourcis par défaut"
          onClick={() => {
            onSaveKeymap({ ...DEFAULT_KEYMAP })
            setKmText(keymapToText(DEFAULT_KEYMAP))
            notify('Raccourcis par défaut rétablis')
          }}
        >
          Valeurs par défaut
        </button>
      </div>
    </div>
  )
}
