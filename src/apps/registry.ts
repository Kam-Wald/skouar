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
    color: '#0284c7',
    name: 'Karneto',
    description: 'Pages et bases de données type Notion : blocs riches, vues de BDD, graphe de liens, rappels, templates, import/export.',
    tag: 'notes & bdd',
    icon: '📓',
    logo: `${import.meta.env.BASE_URL}app-icons/calepin.svg`,
    component: lazy(() => import('./blocs/KarnetoApp')),
    store: () => import('./blocs/store')
  },
  {
    id: 'skrid',
    color: '#d97706',
    name: 'Skrid',
    description: 'Traitement de texte léger, pensé pour écrire un livre (chapitres, compteurs, export PDF).',
    tag: 'écriture',
    icon: '✍️',
    logo: `${import.meta.env.BASE_URL}app-icons/skrid.svg`,
    component: lazy(() => import('./skrid/SkridApp')),
    store: () => import('./skrid/store'),
  },
  {
    id: 'marge',
    color: '#dc2626',
    name: 'Marge',
    description:
      'Visionneuse et annotatrice de PDF : lecture, recherche, surlignage, signature, fusion et gestion des pages.',
    tag: 'pdf',
    icon: '📕',
    logo: `${import.meta.env.BASE_URL}app-icons/marge.svg`,
    component: lazy(() => import('./marge/MargeApp')),
    store: () => import('./marge/store'),
  },
  {
    id: 'skeud',
    color: '#059669',
    name: 'Skeud',
    description: 'Visionneuse + retouche d’images (recadrage, filtres, cadres, traitement par lot).',
    tag: 'photos',
    icon: '🖼️',
    logo: `${import.meta.env.BASE_URL}app-icons/skeud.svg`,
    component: lazy(() => import('./skeud/SkeudApp')),
    store: () => import('./skeud/store'),
  },
  {
    id: 'kod',
    color: '#1e293b',
    name: 'Kod',
    description: 'Éditeur de code léger : coloration, onglets, arbre de fichiers, recherche.',
    tag: 'éditeur de code',
    icon: '💻',
    logo: `${import.meta.env.BASE_URL}app-icons/kod.svg`,
    component: lazy(() => import('./kod/KodApp')),
    store: () => import('./kod/store'),
  },
  {
    id: 'cockpit',
    color: '#ea580c',
    name: 'Cockpit',
    description: 'Pilotage de ta journée : minuteurs Pomodoro, suivi du temps, kanban, matrice urgent/important, rituels.',
    tag: 'productivité & focus',
    icon: '🎛️',
    logo: `${import.meta.env.BASE_URL}app-icons/cockpit.svg`,
    component: lazy(() => import('./cockpit/CockpitApp')),
    store: () => import('./cockpit/store'),
  },
  {
    id: 'unvez',
    color: '#0891b2',
    name: 'Unvez',
    description: 'Calculatrices et convertisseur d’unités, avec mémos enregistrés classables en dossiers.',
    tag: 'unités & calcul',
    icon: '📐',
    logo: `${import.meta.env.BASE_URL}app-icons/unvez.svg`,
    component: lazy(() => import('./unvez/UnvezApp')),
    store: () => import('./unvez/store'),
  },
  {
    id: 'taol',
    color: '#7c3aed',
    name: 'Taol',
    description: 'Tableur local : formules (SOMME, MOYENNE, SI…), multi-feuilles, export CSV, impression.',
    tag: 'tableur',
    icon: '🧮',
    logo: `${import.meta.env.BASE_URL}app-icons/taol.svg`,
    component: lazy(() => import('./taol/TaolApp')),
    store: () => import('./taol/store'),
  },
  {
    id: 'fichorama',
    color: '#eab308',
    name: 'Fichorama',
    description: 'Fiches de notation personnalisables pour tout ce que tu aimes : films, livres, restos, jeux…',
    tag: 'fiches & notation',
    icon: '👢',
    logo: `${import.meta.env.BASE_URL}app-icons/fichorama.svg`,
    component: lazy(() => import('./fichorama/FichoramaApp')),
    store: () => import('./fichorama/store'),
  },
  {
    id: 'racine',
    color: '#14b8a6',
    name: 'Racine',
    description: 'Journal de suivi santé et humeur, 100 % local.',
    tag: 'santé & humeur',
    icon: '🩺',
    logo: `${import.meta.env.BASE_URL}app-icons/racine.svg`,
    desktopOnly: true,
    component: lazy(() => import('./racine/RacineApp')),
    store: () => import('./racine/store'),
  },
  {
    id: 'suricate',
    color: '#7c3aed',
    name: 'Suricate',
    description: 'Le carnet de santé de tes compagnons : pesées, suivi, historique médical, rappels et préparation des consultations.',
    tag: 'santé animale',
    icon: '🐾',
    logo: `${import.meta.env.BASE_URL}app-icons/suricate.svg`,
    component: lazy(() => import('./suricate/SuricateApp')),
    store: () => import('./suricate/store'),
  },
  {
    id: 'tassou',
    color: '#0d9488',
    name: 'Tassou',
    description: 'Convertis et compresse tes images, fichiers audio, documents et archives en local. Télécharge une nouvelle copie et garde ton original intact.',
    tag: 'conversion & compression',
    icon: '🗜️',
    logo: `${import.meta.env.BASE_URL}app-icons/tassou.svg`,
    component: lazy(() => import('./tassou/TassouApp')),
    store: () => import('./tassou/store'),
  },
  {
    id: 'tres',
    color: '#db2777',
    name: 'Tres',
    description: 'Dessine et compose des planches d’inspiration : croquis à main levée, formes vectorielles, références et exports PNG/SVG/PDF.',
    tag: 'dessin & moodboard',
    icon: '✏️',
    logo: `${import.meta.env.BASE_URL}app-icons/tres.svg`,
    component: lazy(() => import('./tres/TresApp')),
    store: () => import('./tres/store'),
  },
  {
    id: 'klevet',
    color: '#4338ca',
    name: 'Klevet',
    description: 'Édition audio locale : enregistrer au micro, écouter, sélectionner, couper et exporter en WAV — le fichier source reste intact.',
    tag: 'audio & montage',
    icon: '🎤',
    logo: `${import.meta.env.BASE_URL}app-icons/klevet.svg`,
    component: lazy(() => import('./klevet/KlevetApp')),
    store: () => import('./klevet/store')
  }
]
