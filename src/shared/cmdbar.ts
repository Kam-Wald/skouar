// Barre commune des applications (lot 4) : types fournis par chaque app à AppShell
// + petit bus d'événements pour commander les vues internes depuis la barre.

export interface CmdSearchScope {
  id: string
  /** libellé précis, ex. « Dans ce PDF », « Dans cette page », « Dans tout le livre » */
  label: string
  placeholder?: string
  /** appelé à chaque frappe : l'app ouvre/met à jour sa propre recherche */
  run: (q: string) => void
}

export interface CmdExportAction {
  id: string
  /** libellé précis de ce qui sera exporté, ex. « Exporter ce PDF annoté — titre-annote.pdf » */
  label: string
  hint?: string
  run: () => void
}

export interface CmdBackupAction {
  id: string
  label: string
  hint?: string
  run: () => void
}

export interface CmdHelpSection {
  title: string
  items: { keys: string; label: string }[]
}

export interface AppCommands {
  search?: CmdSearchScope[]
  exports?: CmdExportAction[]
  /** sauvegardes propres à l'app, destinées à être restaurées (la suite entière reste dans ⚙️ Réglages) */
  backups?: CmdBackupAction[]
  help?: CmdHelpSection[]
}

export function cmdEventName(app: string): string {
  return `skouar:cmd:${app}`
}

export function dispatchCmd(app: string, detail: unknown): void {
  window.dispatchEvent(new CustomEvent(cmdEventName(app), { detail }))
}

export function onCmd<T>(app: string, fn: (detail: T) => void): () => void {
  const h = (e: Event): void => fn((e as CustomEvent<T>).detail)
  window.addEventListener(cmdEventName(app), h)
  return () => window.removeEventListener(cmdEventName(app), h)
}
