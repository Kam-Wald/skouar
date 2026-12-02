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

import { clamp, fmtDuration, fmtTime, parseTimeInput, recordBudgetReached, recordBudgetSeconds, recordBudgetWarning, wholeSegment, RECORD_BUDGET_BYTES } from '../src/apps/klevet/model'
import { buildWaveform, peaksFor } from '../src/apps/klevet/waveform'
import { db, deleteProject, getSource, listMarkersOf, listProjects, saveMarker, saveMarkers, saveProject, saveSource, sourceAsFile, type ProjectRow } from '../src/apps/klevet/store'

describe('Klevet KL1 — logique pure', () => {
  it('fmtTime : secondes, minutes, heures', () => {
    expect(fmtTime(0)).toBe('0:00.0')
    expect(fmtTime(7.25)).toBe('0:07.3')
    expect(fmtTime(65)).toBe('1:05.0')
    expect(fmtTime(3600 + 62.5)).toBe('1:01:02.5')
    expect(fmtTime(-5)).toBe('0:00.0')
    expect(fmtTime(NaN)).toBe('0:00.0')
  })

  it('fmtDuration : libellés lisibles', () => {
    expect(fmtDuration(5)).toBe('5 s')
    expect(fmtDuration(65)).toBe('1 min 05 s')
    expect(fmtDuration(3661)).toBe('1 h 01 min')
  })

  it('clamp et parseTimeInput', () => {
    expect(clamp(5, 0, 3)).toBe(3)
    expect(clamp(-1, 0, 3)).toBe(0)
    expect(parseTimeInput('12.5')).toBe(12.5)
    expect(parseTimeInput('1:05')).toBe(65)
    expect(parseTimeInput('1:02:03,5')).toBe(3723.5)
    expect(parseTimeInput('abc')).toBeNull()
  })

  it('wholeSegment couvre toute la source', () => {
    const s = wholeSegment('src1', 'seg1', 42.5)
    expect(s).toEqual({ id: 'seg1', sourceId: 'src1', start: 0, duration: 42.5 })
  })

  it('budget d’enregistrement dérivé du plafond PCM', () => {
    const budget = recordBudgetSeconds(48000, 2)
    expect(budget).toBeGreaterThan(2000)
    expect(RECORD_BUDGET_BYTES).toBe(500 * 1024 * 1024)
    const frames = RECORD_BUDGET_BYTES / (2 * 2) + 10
    expect(recordBudgetReached(Math.floor(frames), 2)).toBe(true)
    expect(recordBudgetReached(1000, 2)).toBe(false)
    expect(recordBudgetWarning(Math.floor(frames * 0.85), 2)).toBe(true)
    expect(recordBudgetWarning(1000, 2)).toBe(false)
  })
})

describe('Klevet KL1 — forme d’onde multi-niveaux', () => {
  const make = (n: number): Float32Array => {
    const d = new Float32Array(n)
    for (let i = 0; i < n; i++) d[i] = Math.sin(i / 10) * 0.8
    return d
  }

  it('buildWaveform produit une pyramide de niveaux', () => {
    const w = buildWaveform([make(48000)], 1024)
    expect(w.length).toBe(48000)
    expect(w.levels.length).toBeGreaterThan(3)
    expect(w.levels[0].length).toBe(1024)
    expect(w.levels[w.levels.length - 1].length).toBe(1)
  })

  it('peaksFor : zoom arrière agrège correctement (min/max conservés)', () => {
    const w = buildWaveform([make(10000)], 512)
    const full = peaksFor(w, 0, 10000, 100)
    expect(full.length).toBe(100)
    const all = full.reduce((a, p) => ({ min: Math.min(a.min, p.min), max: Math.max(a.max, p.max) }), { min: Infinity, max: -Infinity })
    expect(all.max).toBeGreaterThan(0.7)
    expect(all.min).toBeLessThan(-0.7)
  })

  it('peaksFor : zoom avant sur une plage courte reste fidèle', () => {
    const d = new Float32Array(1000)
    d.fill(0)
    d[500] = 1
    const w = buildWaveform([d], 256)
    const peaks = peaksFor(w, 400, 600, 200)
    const max = peaks.reduce((a, p) => Math.max(a, p.max), -Infinity)
    expect(max).toBe(1)
  })

  it('peaksFor : signal vide ne plante pas', () => {
    const w = buildWaveform([new Float32Array(0)], 64)
    const peaks = peaksFor(w, 0, 0, 50)
    expect(peaks.length).toBe(50)
    expect(peaks[0]).toEqual({ min: 0, max: 0 })
  })

  it('mixdown stéréo : moyenne des canaux', () => {
    const l = new Float32Array(100).fill(1)
    const r = new Float32Array(100).fill(-1)
    const w = buildWaveform([l, r], 10)
    const peaks = peaksFor(w, 0, 100, 10)
    expect(peaks[0].max).toBeCloseTo(0, 5)
  })
})

describe('Klevet KL1 — persistance skouar-klevet', () => {
  const mkProject = (id: string, updatedAt: number): ProjectRow => ({
    id,
    name: `projet ${id}`,
    sourceId: `src-${id}`,
    duration: 12.5,
    sampleRate: 44100,
    channels: 2,
    segments: [wholeSegment(`src-${id}`, `seg-${id}`, 12.5)],
    createdAt: updatedAt - 1000,
    updatedAt
  })

  it('projets : enregistrer, lister (plus récent d’abord), supprimer en cascade', async () => {
    await saveProject(mkProject('a', 1000))
    await saveProject(mkProject('b', 3000))
    await saveProject(mkProject('c', 2000))
    const list = await listProjects()
    expect(list.map((p) => p.id)).toEqual(['b', 'c', 'a'])
    await deleteProject('b')
    expect((await listProjects()).map((p) => p.id)).toEqual(['c', 'a'])
  })

  it('sources binaires : sauvegarde, lecture, conversion en File', async () => {
    await saveProject(mkProject('s1', 5000))
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/wav' })
    await saveSource('s1', { id: 'src-s1', name: 'prise.wav', mime: 'audio/wav', size: 4, blob })
    const src = await getSource('src-s1')
    expect(src?.projectId).toBe('s1')
    expect(src?.size).toBe(4)
    expect(src?.blob).toBeTruthy()
    const f = sourceAsFile(src!)
    expect(f.name).toBe('prise.wav')
    await deleteProject('s1')
    expect(await getSource('src-s1')).toBeUndefined()
  })

  it('marqueurs : triés par temps, supprimés avec le projet', async () => {
    await saveProject(mkProject('m1', 6000))
    await saveMarkers('m1', [
      { id: 'm2', label: 'deuxième', t: 8 },
      { id: 'm1', label: 'premier', t: 2, sourceT: 2 }
    ])
    await saveMarker('m1', { id: 'm3', label: 'troisième', t: 5 })
    const ms = await listMarkersOf('m1')
    expect(ms.map((m) => m.id)).toEqual(['m1', 'm3', 'm2'])
    await deleteProject('m1')
    expect(await listMarkersOf('m1')).toEqual([])
  })

  it('la base skouar-klevet est enregistrée avec les bonnes tables', () => {
    expect(db.name).toBe('skouar-klevet')
    const names = db.tables.map((t) => t.name).sort()
    expect(names).toEqual(['kv', 'markers', 'projects', 'sources'])
  })
})

describe('Klevet KL1 — intégration registre', () => {
  it('tuile klevet active, base couverte par APP_DB_MAP', async () => {
    const { apps, appStoreLoader } = await import('../src/apps/registry')
    const k = apps.find((a) => a.id === 'klevet')
    expect(k?.component).toBeTruthy()
    expect(k?.store).toBeTruthy()
    expect(k?.soon).toBeUndefined()
    expect(k?.tag).toBe('audio & montage')
    const { APP_DB_MAP } = await import('../src/shared/db')
    expect(APP_DB_MAP.klevet).toBe('skouar-klevet')
    const loader = appStoreLoader('klevet')
    const { db: kdb } = await loader!()
    expect(kdb.name).toBe('skouar-klevet')
  })
})
