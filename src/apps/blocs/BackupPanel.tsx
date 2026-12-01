import { useState } from 'react'
import { snapshotBeforeImport } from '../../shared/backup'
import { parseWorkspace, restoreWorkspace } from './workspaceBackup'

export default function BackupPanel({ flush, reopened }: { flush: () => Promise<boolean>; reopened: () => Promise<void> }) {
  const [preview, setPreview] = useState<ReturnType<typeof parseWorkspace> | null>(null)
  const [waitingFile, setWaitingFile] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  return <section aria-label="Sauvegarde de Karneto">
    <h3>Sauvegarde Karneto</h3>
    <label>Importer une sauvegarde JSON <input type="file" accept=".json,application/json" disabled={busy} onChange={async (event) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      setPreview(null)
      setWaitingFile(false)
      try {
        setPreview(parseWorkspace(await file.text()))
        setNotice('')
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Archive Karneto illisible.')
      }
    }}/></label>
    {!!notice && <p role="status">{notice}</p>}
    {preview && <section aria-label="Aperçu de la restauration Karneto">
      <p>Cette sauvegarde remplacera l’espace Karneto par {preview.pages.length} page(s), {preview.media.length} média(s) et {preview.versions.length} version(s).</p>
      <button type="button" className="db-btn" disabled={busy} onClick={async () => {
        setBusy(true)
        try {
          if (!(await flush())) { setNotice('Enregistre tes modifications avant de restaurer.'); return }
          if (!waitingFile && await snapshotBeforeImport() === 'download') {
            setWaitingFile(true)
            setNotice('Téléchargement lancé. Confirme que tu disposes du ZIP de secours.')
            return
          }
          await restoreWorkspace(preview)
          await reopened()
          setNotice('Sauvegarde Karneto restaurée.')
          setPreview(null)
          setWaitingFile(false)
        } catch { setNotice('Restauration impossible. La copie de secours permet de récupérer l’espace précédent.') }
        finally { setBusy(false) }
      }}>{waitingFile ? 'J’ai le ZIP de secours. Restaurer Karneto' : 'Créer une copie de secours et restaurer'}</button>
      <button type="button" className="db-btn" disabled={busy} onClick={() => { setPreview(null); setWaitingFile(false); setNotice('') }}>Annuler</button>
    </section>}
  </section>
}
