import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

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
}

export const apps: AppMeta[] = [
  {
    id: 'karneto',
    color: '#0284c7',
    name: 'Karneto',
    description: 'Pages et bases de données type Notion : blocs riches, vues de BDD, graphe de liens, rappels, templates, import/export.',
    tag: 'notes & bdd',
    icon: '📓',
    logo: `${import.meta.env.BASE_URL}app-icons/calepin.svg`
  },
  {
    id: 'skrid',
    color: '#d97706',
    name: 'Skrid',
    description: 'Traitement de texte léger, pensé pour écrire un livre (chapitres, compteurs, export PDF).',
    tag: 'écriture',
    icon: '✍️',
    logo: `${import.meta.env.BASE_URL}app-icons/skrid.svg`,
    component: lazy(() => import('./skrid/SkridApp'))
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
    component: lazy(() => import('./marge/MargeApp'))
  },
  {
    id: 'skeud',
    color: '#059669',
    name: 'Skeud',
    description: 'Visionneuse + retouche d’images (recadrage, filtres, cadres, traitement par lot).',
    tag: 'photos',
    icon: '🖼️',
    logo: `${import.meta.env.BASE_URL}app-icons/skeud.svg`,
    component: lazy(() => import('./skeud/SkeudApp'))
  },
  {
    id: 'kod',
    color: '#1e293b',
    name: 'Kod',
    description: 'Éditeur de code léger : coloration, onglets, arbre de fichiers, recherche.',
    tag: 'éditeur de code',
    icon: '💻',
    logo: `${import.meta.env.BASE_URL}app-icons/kod.svg`,
    component: lazy(() => import('./kod/KodApp'))
  },
  {
    id: 'cockpit',
    color: '#ea580c',
    name: 'Cockpit',
    description: 'Pilotage de ta journée : minuteurs Pomodoro, suivi du temps, kanban, matrice urgent/important, rituels.',
    tag: 'productivité & focus',
    icon: '🎛️',
    logo: `${import.meta.env.BASE_URL}app-icons/cockpit.svg`,
    component: lazy(() => import('./cockpit/CockpitApp'))
  },
  {
    id: 'unvez',
    color: '#0891b2',
    name: 'Unvez',
    description: 'Calculatrices et convertisseur d’unités, avec mémos enregistrés classables en dossiers.',
    tag: 'unités & calcul',
    icon: '📐',
    logo: `${import.meta.env.BASE_URL}app-icons/unvez.svg`,
    component: lazy(() => import('./unvez/UnvezApp'))
  },
  {
    id: 'taol',
    color: '#7c3aed',
    name: 'Taol',
    description: 'Tableur local : formules (SOMME, MOYENNE, SI…), multi-feuilles, export CSV, impression.',
    tag: 'tableur',
    icon: '🧮',
    logo: `${import.meta.env.BASE_URL}app-icons/taol.svg`,
    component: lazy(() => import('./taol/TaolApp'))
  },
  {
    id: 'fichorama',
    color: '#eab308',
    name: 'Fichorama',
    description: 'Fiches de notation personnalisables pour tout ce que tu aimes : films, livres, restos, jeux…',
    tag: 'fiches & notation',
    icon: '👢',
    logo: `${import.meta.env.BASE_URL}app-icons/fichorama.svg`,
    component: lazy(() => import('./fichorama/FichoramaApp'))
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
    component: lazy(() => import('./racine/RacineApp'))
  },
  {
    id: 'suricate',
    color: '#7c3aed',
    name: 'Suricate',
    description: 'Le carnet de santé de tes compagnons : pesées, suivi, historique médical, rappels et préparation des consultations.',
    tag: 'santé animale',
    icon: '🐾',
    logo: `${import.meta.env.BASE_URL}app-icons/suricate.svg`,
    component: lazy(() => import('./suricate/SuricateApp'))
  },
  {
    id: 'tres',
    color: '#db2777',
    name: 'Tres',
    description: 'Dessin & présentations : formes, flèches, diapos, export SVG/PNG.',
    tag: 'dessin & vectoriel',
    icon: '✏️',
    logo: `${import.meta.env.BASE_URL}app-icons/tres.svg`,
    soon: true
  },
  {
    id: 'kemm',
    color: '#0d9488',
    name: 'Kemm',
    description: 'Convertisseur multiformat + compression de fichiers (images, audio, documents, ZIP…).',
    tag: 'fichiers & zip',
    icon: '🔀',
    logo: `${import.meta.env.BASE_URL}app-icons/kemm.svg`,
    soon: true
  },
  {
    id: 'klevet',
    color: '#4338ca',
    name: 'Klevet',
    description: 'Édition audio (façon Audacity-lite) : enregistrer au micro, couper, gain, fondus, export WAV.',
    tag: 'audio',
    icon: '🎤',
    logo: `${import.meta.env.BASE_URL}app-icons/klevet.svg`,
    soon: true
  }
]
