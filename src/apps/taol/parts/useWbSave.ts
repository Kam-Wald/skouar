import { useEffect, useState } from 'react'
import { flushAllSaves, onSaveStatus, type SaveStatus } from '../store'

// Statut d'enregistrement par classeur (lot 2) + flush de toutes les sauvegardes au démontage.
export function useWbSave(): { savedAtById: Record<string, number>; saveStatusById: Record<string, SaveStatus> } {
  const [savedAtById, setSavedAtById] = useState<Record<string, number>>({})
  const [saveStatusById, setSaveStatusById] = useState<Record<string, SaveStatus>>({})
  useEffect(() => {
    const off = onSaveStatus((id, st) => {
      setSaveStatusById((m) => ({ ...m, [id]: st }))
      if (st === 'saved') setSavedAtById((m) => ({ ...m, [id]: Date.now() }))
    })
    return off
  }, [])
  useEffect(
    () => () => {
      void flushAllSaves()
    },
    []
  )
  return { savedAtById, saveStatusById }
}
