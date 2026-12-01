import type { CmdHelpSection } from '../../shared/cmdbar'

// Aide Skrid partagée : panneau ❓ de la barre commune (lot 4) + popover « ? » de l'éditeur
export const SKRID_HELP: CmdHelpSection[] = [
  {
    title: 'Document',
    items: [
      { keys: 'Ctrl+B / I / U', label: 'gras, italique, souligné' },
      { keys: 'Ctrl+F', label: 'rechercher / remplacer (page ou tout le livre)' },
      { keys: 'Ctrl+Shift+V', label: 'coller sans mise en forme' },
      { keys: 'Ctrl+Entrée', label: 'saut de page' },
      { keys: 'Ctrl+Z / Y', label: 'annuler / rétablir (persistés entre sessions)' },
      { keys: 'Maj+F3', label: 'changer la casse de la sélection' },
      { keys: 'Double-clic', label: 'cocher une case de liste à cocher' },
      { keys: '@', label: 'au curseur : mentionner une fiche / un mémo' },
      { keys: 'Échap', label: 'fermer les popovers, quitter le mode lecture' }
    ]
  },
  {
    title: 'Modes d’écriture',
    items: [
      { keys: 'focus 🎯 / lecture 📖 / machine à écrire ⌨️', label: 'onglet Écriture du ruban' },
      { keys: 'Ctrl+molette', label: 'zoom de la feuille (affichage seul)' }
    ]
  }
]
