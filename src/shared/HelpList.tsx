import type { CmdHelpSection } from './cmdbar'

export const COMMON_HELP: CmdHelpSection = {
  title: 'Commun à toute la suite',
  items: [
    { keys: 'Ctrl+F', label: 'rechercher dans la vue courante' },
    { keys: 'Échap', label: 'fermer le panneau ouvert' },
    { keys: '🏠', label: 'retour au lanceur Skouar' },
    { keys: 'Jour/Nuit', label: 'en haut à droite de chaque vue' }
  ]
}

export default function HelpList({ sections, className = 'cmd-help-list' }: { sections: CmdHelpSection[]; className?: string }): JSX.Element {
  return (
    <>
      {sections.map((sec) => (
        <section key={sec.title || 'divers'}>
          {sec.title && <h4 className="cmd-panel-sub">{sec.title}</h4>}
          <ul className={className}>
            {sec.items.map((it, i) => (
              <li key={i}>
                <b>{it.keys}</b> : {it.label}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
