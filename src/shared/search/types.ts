export interface SearchDoc {
  /** identifiant stable : `<appId>:<id interne>` */
  id: string
  appId: string
  appLabel: string
  title: string
  tags: string
  excerpt: string
  /** destination à ouvrir, ex. `/app/karneto?page=…` */
  route: string
  updatedAt: number
}

export interface SearchAdapter {
  appId: string
  label: string
  /** collecte les documents indexables (hors corbeille) — lecture directe des bases, sans charger les éditeurs */
  collect: () => Promise<Omit<SearchDoc, 'appId' | 'appLabel'>[]>
  /** signature bon marché pour détecter un changement (ajout/modif/suppression/restauration) */
  signature: () => Promise<string>
}

export interface SearchHit {
  doc: SearchDoc
  score: number
}

export interface SearchOutcome {
  hits: SearchHit[]
  /** sources dont la lecture a échoué (résultats partiels) */
  unavailable: string[]
  /** true si l'index a été (re)construit pendant cet appel */
  rebuilt: boolean
}
