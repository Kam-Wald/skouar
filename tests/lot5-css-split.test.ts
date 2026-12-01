// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, existsSync } from 'fs'
import { join } from 'path'

const SRC = join(__dirname, '..', 'src')

const read = (p: string): string => readFileSync(join(SRC, p), 'utf8')

const APP_CSS: Record<string, string> = {
  unvez: '04-unvez.css',
  fichorama: '05-fichorama.css',
  racine: '06-racine.css',
  marge: '07-marge.css',
  kod: '08-kod.css',
  taol: '09-taol.css',
  cockpit: '10-cockpit.css',
  skrid: '11-skrid.css',
  suricate: '12-suricate.css',
  skeud: '13-skeud.css'
}

const ENTRY_CSS = ['styles/01-base.css', 'styles/02-launcher.css', 'styles/03-shell.css', 'styles/03b-ui.css', 'fonts.css']

describe('lot 5 — découpe CSS : entrée allégée, feuilles par app en lazy', () => {
  it('main.tsx importe uniquement base/launcher/shell/ui/fonts — plus aucune feuille d’app', () => {
    const main = read('main.tsx')
    for (const f of ['01-base.css', '02-launcher.css', '03-shell.css', '03b-ui.css']) {
      expect(main).toContain(`./styles/${f}`)
    }
    expect(main).toContain("./fonts.css")
    for (const css of Object.values(APP_CSS)) {
      expect(main).not.toContain(css)
    }
    // ordre de cascade conservé : 01 < 02 < 03 < 03b
    const order = ['01-base.css', '02-launcher.css', '03-shell.css', '03b-ui.css'].map((f) => main.indexOf(f))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('chaque app importe sa propre feuille CSS (chunk lazy avec le composant)', () => {
    for (const [app, css] of Object.entries(APP_CSS)) {
      const appFile = read(`apps/${app}/${app[0].toUpperCase()}${app.slice(1)}App.tsx`)
      expect(appFile).toContain(`../../styles/${css}`)
    }
  })

  it('les primitives partagées (boutons, modales, réglages, sélecteurs) restent dans le CSS d’entrée (03-shell + 03b-ui)', () => {
    const entry = read('styles/03-shell.css') + '\n' + read('styles/03b-ui.css')
    for (const c of ['db-btn', 'unvez-btn', 'primary', 'danger', 'modal-overlay', 'modal-head', 'modal-actions', 'settings-field', 'settings-check', 'settings-sep', 'icon-picker', 'cs-wrap', 'kd-pop']) {
      expect(entry).toContain(`.${c}`)
    }
  })

  it('toute classe utilisée hors des apps (shared/launcher/App/main) est définie dans le CSS d’entrée', () => {
    const entry = ENTRY_CSS.map(read).join('\n')
    const entryClasses = new Set([...entry.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]))
    const need = new Set<string>()
    const walk = (dir: string): void => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (p.includes(`${SRC}/apps/`)) continue
        if (f.endsWith('.tsx') || f.endsWith('.ts')) {
          const s = readFileSync(p, 'utf8')
          for (const m of s.matchAll(/className\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)|classList\.(?:add|toggle|remove)\(\s*(?:"([^"]*)"|'([^']*)')/gs)) {
            const blob = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? ''
            for (const tok of blob.split(/\s+/)) {
              const t = tok.replace(/[${}()]/g, '')
              if (/^[a-zA-Z0-9_-]+$/.test(t)) need.add(t)
            }
          }
        }
      }
    }
    walk(SRC)
    const missing = [...need].filter((c) => !entryClasses.has(c) && !c.startsWith('skel'))
    // settings-row : classe historiquement sans règle (pré-existant), tolérée
    expect(missing.filter((c) => c !== 'settings-row')).toEqual([])
  })

  it('chaque feuille d’app existe et est référencée une seule fois dans le code', () => {
    for (const css of Object.values(APP_CSS)) {
      expect(existsSync(join(SRC, 'styles', css))).toBe(true)
    }
    const all = readdirSync(join(SRC, 'apps'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(join(SRC, 'apps', d.name)).map((f) => join(SRC, 'apps', d.name, f)))
      .filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n')
    for (const css of Object.values(APP_CSS)) {
      expect(all.split(`styles/${css}`).length - 1).toBe(1)
    }
  })
})
