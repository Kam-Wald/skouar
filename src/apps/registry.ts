import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type Dexie from 'dexie'

export interface AppMeta {
  id: string
  name: string
  color: string
  description: string
  tag: string
  icon: string
  logo?: string
  soon?: boolean
  desktopOnly?: boolean
  component?: LazyExoticComponent<ComponentType>
  store?: () => Promise<{ db: Dexie }>
}

export const appStoreLoader = (appId: string): (() => Promise<{ db: Dexie }>) | null => apps.find((a) => a.id === appId)?.store ?? null

export const apps: AppMeta[] = [
  {
    id: 'karneto',
    color: '#238083',
    name: 'Karneto',
    description: 'Organise tes notes et bases de données.',
    tag: 'notes & bdd',
    icon: '📓',
    logo: `${import.meta.env.BASE_URL}app-icons/calepin.svg`,
    component: lazy(() => import('./blocs/KarnetoApp')),
    store: () => import('./blocs/store')
  },
  {
    id: 'skrid',
    color: '#a65d06',
    name: 'Skrid',
    description: 'Écris et structure les chapitres de ton livre.',
    tag: 'écriture',
    icon: '✍️',
    logo: `${import.meta.env.BASE_URL}app-icons/skrid.svg`,
    component: lazy(() => import('./skrid/SkridApp')),
    store: () => import('./skrid/store'),
  },
  {
    id: 'marge',
    color: '#b64b42',
    name: 'Marge',
    description: 'Lis, annote et réorganise tes PDF.',
    tag: 'pdf',
    icon: '📕',
    logo: `${import.meta.env.BASE_URL}app-icons/marge.svg`,
    component: lazy(() => import('./marge/MargeApp')),
    store: () => import('./marge/store'),
  },
  {
    id: 'skeud',
    color: '#2c7952',
    name: 'Skeud',
    description: 'Retouche et recadre tes photos.',
    tag: 'photos',
    icon: '🖼️',
    logo: `${import.meta.env.BASE_URL}app-icons/skeud.svg`,
    component: lazy(() => import('./skeud/SkeudApp')),
    store: () => import('./skeud/store'),
  },
  {
    id: 'kod',
    color: '#596b88',
    name: 'Kod',
    description: 'Édite ton code et retrouve tes fichiers.',
    tag: 'éditeur de code',
    icon: '💻',
    logo: `${import.meta.env.BASE_URL}app-icons/kod.svg`,
    component: lazy(() => import('./kod/KodApp')),
    store: () => import('./kod/store'),
  },
  {
    id: 'cockpit',
    color: '#a94c2b',
    name: 'Cockpit',
    description: 'Planifie tes tâches et suis ton temps.',
    tag: 'productivité & focus',
    icon: '🎛️',
    logo: `${import.meta.env.BASE_URL}app-icons/cockpit.svg`,
    component: lazy(() => import('./cockpit/CockpitApp')),
    store: () => import('./cockpit/store'),
  },
  {
    id: 'unvez',
    color: '#22718a',
    name: 'Unvez',
    description: 'Calcule, convertis des unités et garde tes mémos.',
    tag: 'unités & calcul',
    icon: '📐',
    logo: `${import.meta.env.BASE_URL}app-icons/unvez.svg`,
    component: lazy(() => import('./unvez/UnvezApp')),
    store: () => import('./unvez/store'),
  },
  {
    id: 'taol',
    color: '#7553af',
    name: 'Taol',
    description: 'Crée des tableaux et analyse tes données.',
    tag: 'tableur',
    icon: '🧮',
    logo: `${import.meta.env.BASE_URL}app-icons/taol.svg`,
    component: lazy(() => import('./taol/TaolApp')),
    store: () => import('./taol/store'),
  },
  {
    id: 'fichorama',
    color: '#876418',
    name: 'Fichorama',
    description: 'Crée tes fiches et note tes découvertes.',
    tag: 'fiches & notation',
    icon: '👢',
    logo: `${import.meta.env.BASE_URL}app-icons/fichorama.svg`,
    component: lazy(() => import('./fichorama/FichoramaApp')),
    store: () => import('./fichorama/store'),
  },
  {
    id: 'racine',
    color: '#347a6d',
    name: 'Racine',
    description: 'Tiens un journal de santé et d’humeur.',
    tag: 'santé & humeur',
    icon: '🩺',
    logo: `${import.meta.env.BASE_URL}app-icons/racine.svg`,
    desktopOnly: true,
    component: lazy(() => import('./racine/RacineApp')),
    store: () => import('./racine/store'),
  },
  {
    id: 'suricate',
    color: '#885288',
    name: 'Suricate',
    description: 'Suis la santé et les rendez-vous de tes animaux.',
    tag: 'santé animale',
    icon: '🐾',
    logo: `${import.meta.env.BASE_URL}app-icons/suricate.svg`,
    component: lazy(() => import('./suricate/SuricateApp')),
    store: () => import('./suricate/store'),
  },
  {
    id: 'tassou',
    color: '#287569',
    name: 'Tassou',
    description: 'Convertis et compresse tes images, sons, documents et archives.',
    tag: 'conversion & compression',
    icon: '🗜️',
    logo: `${import.meta.env.BASE_URL}app-icons/tassou.svg`,
    component: lazy(() => import('./tassou/TassouApp')),
    store: () => import('./tassou/store'),
  },
  {
    id: 'tres',
    color: '#7f52aa',
    name: 'Tres',
    description: 'Dessine et compose des planches d’inspiration.',
    tag: 'dessin & moodboard',
    icon: '✏️',
    logo: `${import.meta.env.BASE_URL}app-icons/tres.svg`,
    component: lazy(() => import('./tres/TresApp')),
    store: () => import('./tres/store'),
  },
  {
    id: 'klevet',
    color: '#4659a4',
    name: 'Klevet',
    description: 'Enregistre et monte tes pistes audio.',
    tag: 'audio & montage',
    icon: '🎤',
    logo: `${import.meta.env.BASE_URL}app-icons/klevet.svg`,
    component: lazy(() => import('./klevet/KlevetApp')),
    store: () => import('./klevet/store')
  },
  {
    id: 'trameflash',
    color: '#c2410c',
    name: 'Trameflash',
    description: 'Monte tes vidéos, ajoute du son et crée tes sous-titres.',
    tag: 'vidéo & montage',
    icon: '🎬',
    logo: `${import.meta.env.BASE_URL}app-icons/trameflash.svg`,
    component: lazy(() => import('./trameflash/TrameflashApp')),
    store: () => import('./trameflash/store')
  }
]
