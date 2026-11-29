import { useEffect, useState } from 'react'
import AppShell from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { apps } from '../registry'
import { ensureDefaultProject, listProjects, type KodProject } from './store'

const app = apps.find((a) => a.id === 'kod')!

export default function KodApp() {
  const [projects, setProjects] = useState<KodProject[]>([])
  const [toast, setToast] = useState('')

  useEffect(() => {
    let alive = true
    void ensureDefaultProject()
      .then(() => listProjects())
      .then((ps) => {
        if (alive) setProjects(ps)
      })
      .catch(() => {
        if (alive) notify('Lecture impossible — état vide en mémoire, rien n’est écrit')
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent<string>).detail ?? '')
    window.addEventListener('skouar:toast', on)
    return () => window.removeEventListener('skouar:toast', on)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(t)
  }, [toast])

  const sidebar = (
    <>
      <p className="kd-side-label">Projets</p>
      {projects.map((p) => (
        <button key={p.id} type="button" className="kd-side-btn">
          {p.name}
        </button>
      ))}
    </>
  )

  return (
    <AppShell appId="kod" appName="Kod" logo={app.logo!} sidebar={sidebar}>
      <section className="kd-view">
        <h2>Kod</h2>
        <p className="kd-muted">
          {projects.length} projet(s) — « {projects[0]?.name ?? 'Mon projet'} ».
          L’arbre de fichiers, l’éditeur et les onglets arrivent par sous-parties (6.2+).
        </p>
      </section>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppShell>
  )
}
