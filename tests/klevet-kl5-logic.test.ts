// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { arrayBuffer?: unknown }).arrayBuffer) {
  ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
    const self = this
    return new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(fr.result as ArrayBuffer)
      fr.onerror = () => rej(fr.error)
      fr.readAsArrayBuffer(self)
    })
  }
}

import { buildProjectPackage, importProjectPackage, parseProjectPackage, PackageError, PACKAGE_FORMAT, PACKAGE_VERSION } from '../src/apps/klevet/package'
import { zipFiles, unzipFiles } from '../src/shared/zip'
import { listProjects, listSourcesOf, listMarkersOf, getProject, type ProjectRow, type SourceRow } from '../src/apps/klevet/store'
import { wholeSegment } from '../src/apps/klevet/model'
import { dumpAll } from '../src/shared/backup'

const mkProject = (): ProjectRow => {
  const now = Date.now()
  return {
    id: 'p1',
    name: 'Interview',
    sourceId: 's1',
    duration: 12,
    sampleRate: 44100,
    channels: 2,
    segments: [wholeSegment('s1', 'seg1', 12)],
    createdAt: now,
    updatedAt: now
  }
}

const mkSources = (): SourceRow[] => [
  { id: 's1', projectId: 'p1', name: 'prise.wav', mime: 'audio/wav', size: 8, blob: new Blob([new Uint8Array(8)], { type: 'audio/wav' }) }
]

describe('Klevet KL5 — paquet projet .klevet.zip', () => {
  it('aller-retour : build → parse → import crée un nouveau projet complet', async () => {
    const blob = await buildProjectPackage(mkProject(), [{ id: 'm1', label: 'début', t: 2 }], mkSources())
    const file = new File([blob], 'projet.klevet.zip', { type: 'application/zip' })
    const parsed = await parseProjectPackage(file)
    expect(parsed.name).toBe('Interview')
    expect(parsed.segments.length).toBe(1)
    expect(parsed.sources.length).toBe(1)
    expect(parsed.markers[0].label).toBe('début')

    const p = await importProjectPackage(file)
    expect(p.id).not.toBe('p1')
    expect(p.name).toBe('Interview (import)')
    const back = await getProject(p.id)
    expect(back?.segments[0].sourceId).not.toBe('s1') // ids régénérés
    const srcs = await listSourcesOf(p.id)
    expect(srcs.length).toBe(1)
    expect(srcs[0].id).toBe(back?.segments[0].sourceId)
    const ms = await listMarkersOf(p.id)
    expect(ms.length).toBe(1)
  })

  it('rejette : mauvais format, mauvaise version, segment invalide, source manquante, ZIP corrompu', async () => {
    const good = await buildProjectPackage(mkProject(), [], mkSources())
    const entries = await unzipFiles(good)
    const manifest = JSON.parse(new TextDecoder().decode(entries.find((e) => e.name === 'manifest.json')!.data))

    const withManifest = async (m: unknown): Promise<File> => {
      const rest = entries.filter((e) => e.name !== 'manifest.json')
      const blob = await zipFiles([...rest, { name: 'manifest.json', data: JSON.stringify(m) }])
      return new File([blob], 'x.klevet.zip', { type: 'application/zip' })
    }

    await expect(parseProjectPackage(await withManifest({ ...manifest, format: 'autre' }))).rejects.toThrow(PackageError)
    await expect(parseProjectPackage(await withManifest({ ...manifest, version: 99 }))).rejects.toThrow(/[Vv]ersion/)
    await expect(
      parseProjectPackage(await withManifest({ ...manifest, project: { ...manifest.project, segments: [{ id: 'x', sourceId: 's1', start: 0, duration: -1 }] } }))
    ).rejects.toThrow(/[Ss]egment/)
    await expect(
      parseProjectPackage(await withManifest({ ...manifest, project: { ...manifest.project, segments: [{ id: 'x', sourceId: 'absente', start: 0, duration: 1 }] } }))
    ).rejects.toThrow(/absente/)
    await expect(parseProjectPackage(new File([new Uint8Array([1, 2, 3])], 'x.zip'))).rejects.toThrow(/ZIP/)
    // import ne crée rien en cas d'échec
    const before = (await listProjects()).length
    await expect(importProjectPackage(new File([new Uint8Array([1])], 'x.zip'))).rejects.toThrow()
    expect((await listProjects()).length).toBe(before)
  })

  it('constantes de format versionnées', () => {
    expect(PACKAGE_FORMAT).toBe('klevet-project')
    expect(PACKAGE_VERSION).toBe(1)
  })
})

describe('Klevet KL5 — intégration sauvegarde globale Skouar', () => {
  it('la base skouar-klevet est couverte par dumpAll (APP_DB_MAP)', async () => {
    const { APP_DB_MAP } = await import('../src/shared/db')
    expect(APP_DB_MAP.klevet).toBe('skouar-klevet')
    const p = mkProject()
    const { saveProject, saveSource } = await import('../src/apps/klevet/store')
    await saveProject(p)
    await saveSource('p1', mkSources()[0])
    const dump = await dumpAll()
    expect(dump.idb['skouar-klevet']).toBeTruthy()
    expect(dump.idb['skouar-klevet'].stores.projects.records.length).toBeGreaterThanOrEqual(1)
    expect(dump.idb['skouar-klevet'].stores.sources.records.length).toBeGreaterThanOrEqual(1)
  })
})
