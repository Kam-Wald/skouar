// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  localStorage.clear()
})

import { categorySeverity, lineSeverity, synthese, stampLastBackup, readLastBackup, STATUS_LABELS, type DiagCategory } from '../src/shared/diagnostic/model'
import { buildReportText, sanitizeDescription, reportFileName } from '../src/shared/diagnostic/report'
import { collectAll, collectStorage, deviceMeta } from '../src/shared/diagnostic/collectors'

async function waitFor(React: any, fn: () => boolean, ms = 15000): Promise<void> {
  const t0 = Date.now()
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('waitFor timeout')
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
  }
}


const cat = (lines: DiagCategory['lines']): DiagCategory => ({ id: 'x', title: 'X', icon: '•', lines })

describe('Diagnostic — classification des résultats', () => {
  it('STATUS_LABELS couvre les 5 états du CDC', () => {
    expect(Object.keys(STATUS_LABELS).sort()).toEqual(['denied', 'not-tested', 'to-check', 'unavailable', 'verified'])
    expect(STATUS_LABELS.verified).toBe('Vérifié')
    expect(STATUS_LABELS.denied).toBe('Permission refusée')
  })

  it('lineSeverity : refus = ko, à-vérifier avec action = warn, indisponible = info', () => {
    expect(lineSeverity({ id: 'a', label: '', status: 'denied' })).toBe('ko')
    expect(lineSeverity({ id: 'a', label: '', status: 'to-check', action: 'x' })).toBe('warn')
    expect(lineSeverity({ id: 'a', label: '', status: 'to-check' })).toBe('ok')
    expect(lineSeverity({ id: 'a', label: '', status: 'unavailable' })).toBe('info')
    expect(lineSeverity({ id: 'a', label: '', status: 'verified' })).toBe('ok')
  })

  it('synthèse : priorité aux problèmes avec action, puis avertissements, puis contrôles non testés', () => {
    const ok = cat([{ id: '1', label: '', status: 'verified' }])
    const warn = cat([{ id: '2', label: '', status: 'to-check', action: 'faire X' }])
    const ko = cat([{ id: '3', label: '', status: 'denied' }])
    expect(synthese([ok, warn]).severity).toBe('warn')
    expect(synthese([ok, warn, ko]).severity).toBe('ko')
    expect(synthese([ok, cat([{ id: '4', label: '', status: 'not-tested' }])]).text).toContain('non testé')
    expect(synthese([ok]).text).toBe('Tous les contrôles disponibles sont passés')
    expect(categorySeverity(ko)).toBe('ko')
  })

  it('dernier export de sauvegarde : stamp + relecture, repli si absent', () => {
    expect(readLastBackup()).toBeNull()
    stampLastBackup(1700000000000)
    expect(readLastBackup()).toBe(1700000000000)
  })
})

describe('Diagnostic — fiche d’assistance (champs exportés)', () => {
  const categories: DiagCategory[] = [
    cat([
      { id: 'v', label: 'Version de Skouar', value: '0.1.0', status: 'verified' },
      { id: 'q', label: 'Stockage disponible pour Skouar dans ce navigateur', value: '≈ 800 Mo libres', status: 'verified', estimated: true, detail: 'Budget de l’origine Web (estimé).' }
    ])
  ]
  categories[0].id = 'offline'
  categories[0].title = 'Skouar et fonctionnement hors ligne'

  it('contient version, navigateur, mode, description et résultats — avec libellés d’état en texte', () => {
    const txt = buildReportText({
      description: '  La conversion   échoue\ndepuis hier ',
      categories,
      selectedCategoryIds: ['offline'],
      guided: [{ testId: 'audio', label: 'Sortie audio', ranAt: 1700000000000, status: 'to-check', value: 'Son non entendu', detail: 'Contrôle le volume.' }],
      meta: { mode: 'Onglet navigateur', browser: 'Firefox', os: 'Linux' }
    })
    expect(txt).toContain('FICHE D’ASSISTANCE SKOUAR')
    expect(txt).toContain('Version de Skouar :')
    expect(txt).toContain('Navigateur (famille, indicatif) : Firefox')
    expect(txt).toContain('Mode d’ouverture : Onglet navigateur')
    expect(txt).toContain('La conversion échoue depuis hier')
    expect(txt).toContain('— À vérifier')
    expect(txt).toContain('(estimé)')
    expect(txt).toContain('Tests guidés exécutés')
    expect(txt).toContain('Son non entendu')
  })

  it('catégorie retirée de la sélection = absente de la fiche ; tests guidés vides = section absente', () => {
    const txt = buildReportText({
      description: '',
      categories,
      selectedCategoryIds: [],
      guided: [],
      meta: { mode: 'Onglet navigateur', browser: 'Chrome / Chromium', os: 'Windows 10/11' }
    })
    expect(txt).not.toContain('Stockage disponible')
    expect(txt).not.toContain('Tests guidés exécutés')
    expect(txt).toContain('(aucune description fournie)')
  })

  it('sanitizeDescription : espaces normalisés, tronqué à 2000 caractères', () => {
    expect(sanitizeDescription('a\n\n  b   c')).toBe('a b c')
    expect(sanitizeDescription('x'.repeat(5000)).length).toBe(2000)
  })

  it('nom de fichier .txt déterministe au format attendu', () => {
    expect(reportFileName()).toMatch(/^skouar-assistance-\d{4}-\d{2}-\d{2}\.txt$/)
  })
})

describe('Diagnostic — collecteurs passifs (jsdom)', () => {
  it('collectAll retourne les 4 catégories du CDC avec des lignes nommées', async () => {
    const cats = await collectAll()
    expect(cats.map((c) => c.id)).toEqual(['offline', 'storage', 'device', 'media'])
    for (const c of cats) {
      expect(c.lines.length).toBeGreaterThan(3)
      for (const l of c.lines) expect(l.status).toBeTruthy()
    }
    const storage = cats.find((c) => c.id === 'storage')!
    expect(storage.lines.some((l) => l.id === 'idb')).toBe(true)
    expect(storage.lines.some((l) => l.id === 'ls')).toBe(true)
    const offline = cats.find((c) => c.id === 'offline')!
    expect(offline.lines.some((l) => l.id === 'version')).toBe(true)
    expect(offline.lines.some((l) => l.id === 'online' && l.detail?.includes('mode avion'))).toBe(true)
  })

  it('collectStorage : dernière sauvegarde affichée seulement si stampée', async () => {
    let c = await collectStorage()
    expect(c.lines.find((l) => l.id === 'last-backup')?.status).toBe('not-tested')
    stampLastBackup(Date.now())
    c = await collectStorage()
    const lb = c.lines.find((l) => l.id === 'last-backup')
    expect(lb?.status).toBe('verified')
    expect(lb?.detail).toContain('ne prouve pas')
  })

  it('deviceMeta : familles indicatives déduites de l’UA', () => {
    const m = deviceMeta()
    expect(m.mode).toBe('Onglet navigateur')
    expect(m.browser.length).toBeGreaterThan(3)
    expect(m.os.length).toBeGreaterThan(3)
  })
})

describe('Diagnostic — onglet dans les réglages (smoke jsdom)', () => {
  it('l’onglet 🔎 Diagnostic existe et affiche synthèse + catégories + 3 actions', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { SettingsDialog } = await import('../src/shared/Settings')
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(SettingsDialog, { appId: 'tres', appName: 'Tres', onClose: () => {} }))
    })
    const tab = Array.from(div.querySelectorAll('[role="tab"]')).find((t) => t.textContent?.includes('Diagnostic')) as HTMLElement
    expect(tab).toBeTruthy()
    await React.act(async () => {
      tab.click()
      await new Promise((r) => setTimeout(r, 1200))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 1200))
    })
    const panel = div.querySelector('#settings-panel-diagnostic')
    expect(panel).toBeTruthy()
    await waitFor(React, () => (panel!.textContent ?? '').includes('Dernier contrôle'))
    expect(panel!.textContent).toContain('Choisir un problème')
    expect(panel!.textContent).toContain('Choisir un problème')
    expect(panel!.textContent).toContain('Exporter une fiche')
    expect(panel!.textContent).toContain('Dernier contrôle')
    expect(panel!.textContent).toContain('Skouar et fonctionnement hors ligne')
    expect(panel!.textContent).toContain('Stockage local et sauvegardes')
    expect(panel!.textContent).toContain('Appareil, système et affichage')
    expect(panel!.textContent).toContain('Fichiers et compatibilité multimédia')
    expect(panel!.querySelectorAll('.diag-badge').length).toBeGreaterThan(5)
    root.unmount()
    div.remove()
  })

  it('menu « Choisir un problème » liste les 7 symptômes et ouvre un test guidé', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { SettingsDialog } = await import('../src/shared/Settings')
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(SettingsDialog, { appId: 'tres', appName: 'Tres', onClose: () => {} }))
    })
    await React.act(async () => {
      ;(Array.from(div.querySelectorAll('[role="tab"]')).find((t) => t.textContent?.includes('Diagnostic')) as HTMLElement).click()
      await new Promise((r) => setTimeout(r, 1200))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 1200))
    })
    await waitFor(React, () => (div.textContent ?? '').includes('Dernier contrôle'))
    const menuBtn = Array.from(div.querySelectorAll('button')).find((b) => b.textContent?.includes('Choisir un problème')) as HTMLButtonElement
    await React.act(async () => {
      menuBtn.click()
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(div.textContent).toContain('Mes données ne semblent pas s’enregistrer')
    expect(div.textContent).toContain('La caméra ne marche pas')
    const item = Array.from(div.querySelectorAll('.diag-menu-item')).find((b) => b.textContent?.includes('s’enregistrer')) as HTMLButtonElement
    await React.act(async () => {
      item.click()
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(div.textContent).toContain('Lancer le test d’écriture')
    root.unmount()
    div.remove()
  })

  it('aperçu d’export : sélection de catégories + copie/téléchargement présents, fiche sans nom de fichier utilisateur', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { SettingsDialog } = await import('../src/shared/Settings')
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(SettingsDialog, { appId: 'tres', appName: 'Tres', onClose: () => {} }))
    })
    await React.act(async () => {
      ;(Array.from(div.querySelectorAll('[role="tab"]')).find((t) => t.textContent?.includes('Diagnostic')) as HTMLElement).click()
      await new Promise((r) => setTimeout(r, 1200))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 1200))
    })
    await waitFor(React, () => (div.textContent ?? '').includes('Dernier contrôle'))
    const exportBtn = Array.from(div.querySelectorAll('button')).find((b) => b.textContent?.includes('Exporter une fiche')) as HTMLButtonElement
    await React.act(async () => {
      exportBtn.click()
      await new Promise((r) => setTimeout(r, 120))
    })
    expect(div.querySelector('.diag-export')).toBeTruthy()
    expect(div.textContent).toContain('Copier le texte')
    expect(div.textContent).toContain('Télécharger (.txt)')
    const preview = div.querySelector('.diag-report-preview')!.textContent ?? ''
    expect(preview).toContain('FICHE D’ASSISTANCE SKOUAR')
    expect(preview).toContain('Stockage local et sauvegardes')
    expect(preview).not.toContain('secret-document-utilisateur')
    const cb = Array.from(div.querySelectorAll('.diag-cats-pick input[type="checkbox"]'))
    expect(cb.length).toBe(5)
    await React.act(async () => {
      ;(cb[1] as HTMLInputElement).click()
      await new Promise((r) => setTimeout(r, 60))
    })
    const preview2 = div.querySelector('.diag-report-preview')!.textContent ?? ''
    expect(preview2).not.toContain('== 💾 Stockage local et sauvegardes ==')
    root.unmount()
    div.remove()
  })
})
