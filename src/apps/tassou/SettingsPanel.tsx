import { useRef } from 'react'
import { notify } from '../../shared/notify'
import { importData } from './io'
import { db, type TassouSettings } from './store'

interface Props {
  settings: TassouSettings
  onSettings: (patch: Partial<TassouSettings>) => void
  onRestore: () => Promise<void>
}

export default function SettingsPanel({ settings, onSettings, onRestore }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)

  const onImportFile = async (f: File): Promise<void> => {
    try {
      const text = new TextDecoder().decode(await (await import('../../shared/zip')).blobToU8(f))
      const r = await importData(db, text)
      await onRestore()
      notify(`Sauvegarde Tassou restaurée · ${r.profiles} profil(s)`)
      window.dispatchEvent(new CustomEvent('skouar:settings'))
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Restauration impossible')
    }
  }

  return (
    <div className="tassou-settings">
      <p className="tassou-side-label">Nommage des sorties</p>
      <label className="tassou-field">
        <span>Préfixe</span>
        <input type="text" value={settings.namingPrefix} onChange={(e) => onSettings({ namingPrefix: e.target.value })} placeholder="ex. web-" />
      </label>
      <label className="tassou-field">
        <span>Suffixe</span>
        <input type="text" value={settings.namingSuffix} onChange={(e) => onSettings({ namingSuffix: e.target.value })} placeholder="ex. -tassou" />
      </label>
      <label className="tassou-field check">
        <input type="checkbox" checked={settings.numbering} onChange={(e) => onSettings({ numbering: e.target.checked })} />
        <span>Numéroter en cas de collision de nom</span>
      </label>
      <label className="tassou-field check">
        <input type="checkbox" checked={settings.stripMeta} onChange={(e) => onSettings({ stripMeta: e.target.checked })} />
        <span>Retirer EXIF et localisation par défaut (Web/Email)</span>
      </label>
      <p className="tassou-side-label">Données</p>
      <p className="tassou-side-hint">Les profils et réglages peuvent être sauvegardés. Les résultats restent disponibles dans la session en cours.</p>
      <button type="button" className="tassou-btn ghost" onClick={() => fileRef.current?.click()}>
        Restaurer une sauvegarde Tassou (JSON)…
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="tassou-hidden-input"
        aria-label="Restaurer une sauvegarde Tassou"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void onImportFile(f)
          e.target.value = ''
        }}
      />
    </div>
  )
}
