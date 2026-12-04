// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import {
  FORMAT_SIZE, addAudio, addClip, addTitle, clipAt, moveClip, newProject,
  removeClip, replaceClipMedia, splitClip, totalDuration, validateProject
} from '../src/apps/trameflash/model'

const video = { id: 'v1', name: 'a.mp4', kind: 'video' as const, mime: 'video/mp4', size: 10, duration: 20, width: 1920, height: 1080 }
const video2 = { id: 'v2', name: 'b.mp4', kind: 'video' as const, mime: 'video/mp4', size: 10, duration: 8, width: 1280, height: 720 }
const img = { id: 'i1', name: 'p.png', kind: 'image' as const, mime: 'image/png', size: 5, duration: null, width: 800, height: 600 }
const song = { id: 's1', name: 'zik.mp3', kind: 'audio' as const, mime: 'audio/mpeg', size: 9, duration: 60, width: null, height: null }

describe('trameflash V0 — modèle de montage', () => {
  it('ajoute des clips, calcule la durée totale et retrouve le clip à t', () => {
    let p = newProject('Démo')
    p = addClip(p, video)
    p = addClip(p, video2)
    expect(p.clips).toHaveLength(2)
    expect(totalDuration(p)).toBe(28)
    expect(clipAt(p, 25)?.mediaId).toBe('v2')
    expect(clipAt(p, 25)?.local).toBe(5)
    expect(clipAt(p, 19.9)?.mediaId).toBe('v1')
    expect(clipAt(p, 20)?.mediaId).toBe('v2') // jonction = début du second
  })

  it('split au curseur crée deux clips cohérents', () => {
    let p = addClip(newProject('x'), video)
    const { project, secondId } = splitClip(p, p.clips[0].id, 8)
    expect(secondId).toBeTruthy()
    expect(project.clips).toHaveLength(2)
    expect(project.clips[0].dur).toBe(8)
    expect(project.clips[1].in).toBe(8)
    expect(project.clips[1].dur).toBe(12)
    expect(totalDuration(project)).toBe(20)
    // split hors du clip = no-op
    expect(splitClip(project, project.clips[0].id, 100).secondId).toBeNull()
  })

  it('removeClip ripple rapproche clips, audio et titres (synchro préservée)', () => {
    let p = newProject('x')
    p = addClip(p, video)          // 0..20
    p = addClip(p, video2)         // 20..28
    p = addAudio(p, song)          // start 0
    p = addTitle(p)                // start 0
    p = { ...p, audio: [{ ...p.audio[0], start: 22 }], titles: [{ ...p.titles[0], start: 25, dur: 3 }] }
    const q = removeClip(p, p.clips[0].id, true)
    expect(q.clips.map((c) => c.start)).toEqual([0])
    expect(q.audio[0].start).toBe(2)   // 22 - 20
    expect(q.titles[0].start).toBe(5)  // 25 - 20
    const q2 = removeClip(p, p.clips[0].id, false)
    expect(q2.clips.map((c) => c.start)).toEqual([20]) // vide laissé
    expect(q2.titles[0].start).toBe(25)
  })

  it('moveClip avec accrochage aux bords', () => {
    let p = addClip(newProject('x'), video)
    p = addClip(p, video2)
    const moved = moveClip(p, p.clips[1].id, 20.1, 0.25) // accroche au début du clip 1
    expect(moved.clips.find((c) => c.mediaId === 'v2')?.start).toBe(20)
    const moved2 = moveClip(p, p.clips[0].id, 27.9, 0.25)
    expect(moved2.clips.find((c) => c.mediaId === 'v1')?.start).toBe(28)
  })

  it('replaceClipMedia refuse une source trop courte et ajuste sinon', () => {
    let p = addClip(newProject('x'), video) // dur 20
    const short = { ...video2, id: 'v3', duration: 5 }
    expect(replaceClipMedia(p, p.clips[0].id, short)).toBeNull()
    const ok = { ...video2, id: 'v4', duration: 30 }
    const q = replaceClipMedia(p, p.clips[0].id, ok)
    expect(q?.clips[0].mediaId).toBe('v4')
  })

  it('formats de projet et validation', () => {
    expect(FORMAT_SIZE['9:16']).toEqual({ width: 720, height: 1280, label: expect.any(String) })
    const p = addTitle(addAudio(addClip(newProject('x', '1:1'), img), song))
    expect(() => validateProject(JSON.parse(JSON.stringify(p)))).not.toThrow()
    expect(() => validateProject({ id: 3 })).toThrow()
    expect(() => validateProject({ id: 'a', name: 'x', format: '4:3' })).toThrow()
  })
})

describe('trameflash V0 — store', () => {
  it('projets + médias CRUD, usage des médias, clearAllTables', async () => {
    const store = await import('../src/apps/trameflash/store')
    await store.clearAllTables()
    const p = newProject('Démo')
    await store.putProject(p)
    expect((await store.listProjects()).map((x) => x.id)).toContain(p.id)
    const m: import('../src/apps/trameflash/store').MediaRow = { ...video, projectId: p.id, blob: new Blob(['x']) }
    await store.putMedia(m)
    expect((await store.listMedia(p.id))).toHaveLength(1)
    const p2 = addClip(p, video)
    expect(store.mediaUsage(p2, 'v1')).toContain('clips vidéo')
    expect(store.mediaUsage(p2, 'zzz')).toEqual([])
    await store.delMedia('v1')
    await store.delProject(p.id)
    expect(await store.listProjects()).toHaveLength(0)
  })
})

describe('trameflash V0 — capacités d’export', () => {
  it('exportCaps ne plante pas sans MediaRecorder et rapporte un mime ou null', async () => {
    const { exportCaps } = await import('../src/apps/trameflash/render')
    const caps = exportCaps()
    expect(typeof caps.mp4).toBe('boolean')
    expect(caps.mime === null || typeof caps.mime === 'string').toBe(true)
  })
})

describe('trameflash V1a — paquet portable .trameflash.zip', () => {
  it('export → parse → import : le montage et les médias survivent, ids regénérés', async () => {
    const { newProject, addClip, addAudio, addTitle } = await import('../src/apps/trameflash/model')
    const pkg = await import('../src/apps/trameflash/package')
    const store = await import('../src/apps/trameflash/store')
    await store.clearAllTables()
    let p = newProject('Démo zip', '9:16')
    p = addClip(p, video)
    p = addAudio(p, song)
    p = addTitle(p)
    const m1: import('../src/apps/trameflash/store').MediaRow = { ...video, projectId: p.id, blob: new Blob(['VID'], { type: 'video/mp4' }) }
    const m2: import('../src/apps/trameflash/store').MediaRow = { ...song, projectId: p.id, blob: new Blob(['SON'], { type: 'audio/mpeg' }) }
    const blob = await pkg.exportProjectPackage(p, [m1, m2])
    expect(blob.size).toBeGreaterThan(100)
    const parsed = await pkg.parseProjectPackage(blob)
    expect(parsed.project.name).toBe('Démo zip')
    expect(parsed.project.format).toBe('9:16')
    expect(parsed.media).toHaveLength(2)
    const readBlob = (b: Blob): Promise<string> => new Promise((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.onerror = () => rej(new Error('read'))
      r.readAsText(b)
    })
    expect(await readBlob(parsed.media[0].blob)).toBe('VID')
    const re = await pkg.importProjectPackage(blob)
    expect(re.project.id).not.toBe(p.id)
    expect(re.project.clips[0].mediaId).not.toBe('v1')
    expect(re.media.every((m) => m.projectId === re.project.id)).toBe(true)
    // médias référencés mais absents = rejeté
    const bad = await pkg.exportProjectPackage(p, [m1]) // m2 (audio) manquante
    await expect(pkg.parseProjectPackage(bad)).rejects.toThrow(/absent/)
    // mauvais format = rejeté
    await expect(pkg.parseProjectPackage(new Blob([JSON.stringify({ format: 'x' })]))).rejects.toThrow()
  })
})

describe('trameflash V1b1 — réglages image, filtres, transitions', () => {
  it('fxToCssFilter : neutre par défaut, réglages et filtres nommés avec intensité', async () => {
    const { fxToCssFilter, defaultFx } = await import('../src/apps/trameflash/model')
    expect(fxToCssFilter(undefined)).toBe('none')
    expect(fxToCssFilter(defaultFx())).toBe('none')
    const f = fxToCssFilter({ ...defaultFx(), brightness: 1.2, contrast: 0.9 })
    expect(f).toContain('brightness(1.2)')
    expect(f).toContain('contrast(0.9)')
    const nb = fxToCssFilter({ ...defaultFx(), filter: 'nb', filterIntensity: 0.5 })
    expect(nb).toBe('grayscale(0.5)')
    const sepia = fxToCssFilter({ ...defaultFx(), filter: 'sepia', filterIntensity: 1 })
    expect(sepia).toBe('sepia(0.55)')
  })

  it('maxTransitionOut : limité par le média suivant, la source et 3 s', async () => {
    const { newProject, addClip, maxTransitionOut } = await import('../src/apps/trameflash/model')
    let p = addClip(newProject('x'), video)   // 0..20, source 20s
    p = addClip(p, video2)                     // 20..28, source 8s
    const c0 = p.clips[0]
    expect(maxTransitionOut(p, c0, 20)).toBe(0) // source: 20 - 0 - 20 = 0
    expect(maxTransitionOut(p, p.clips[1], 8)).toBe(0)
    const long = { ...video, id: 'v9', duration: 30 }
    let q = addClip(newProject('y'), long, 10) // clip de 10 s dans une source de 30 s
    q = addClip(q, video2)                     // suivant : 8 s
    expect(maxTransitionOut(q, q.clips[0], 30)).toBe(3) // min(10, 8, 20, 3) = 3
  })
})

describe('trameflash V2a — sous-titres + .srt', () => {
  it('exportSrt / parseSrt aller-retour, tolérance virgule/point', async () => {
    const { newProject, addSubtitle, exportSrt, parseSrt, removeClip } = await import('../src/apps/trameflash/model')
    let p = newProject('x')
    p = addSubtitle(p, 1.5)
    p = { ...p, subtitles: [{ id: 's1', start: 1.5, dur: 2.25, text: 'Bonjour' }, { id: 's2', start: 4, dur: 1, text: 'le monde' }] }
    const srt = exportSrt(p)
    expect(srt).toContain('00:00:01,500 --> 00:00:03,750')
    expect(srt).toContain('Bonjour')
    const back = parseSrt(srt.replace(/,/g, '.')) // tolère le point
    expect(back).toHaveLength(2)
    expect(back[0].start).toBeCloseTo(1.5)
    expect(back[0].dur).toBeCloseTo(2.25)
    expect(back[1].text).toBe('le monde')
  })

  it('removeClip ripple décale aussi les sous-titres', async () => {
    const { newProject, addClip, addSubtitle, removeClip } = await import('../src/apps/trameflash/model')
    let p = addClip(newProject('x'), video)
    p = addSubtitle(p, 15)
    const q = removeClip(p, p.clips[0].id, true)
    expect(q.subtitles[0].start).toBe(0) // sous-titre dans la zone supprimée = ramené au point de coupe
  })
})

describe('trameflash V2b — silences', () => {
  it('detectSilences trouve les zones attendues dans un buffer synthétique', async () => {
    const { detectSilences, DEFAULT_SILENCE } = await import('../src/apps/trameflash/silences')
    const sr = 8000
    const d = new Float32Array(sr * 4)
    const buf = { getChannelData: () => d, sampleRate: sr, duration: 4 } as unknown as AudioBuffer
    for (let i = 0; i < d.length; i++) {
      const t = i / sr
      d[i] = t >= 1 && t < 3 ? 0 : 0.5 * Math.sin(2 * Math.PI * 440 * t) // silence 1s..3s
    }
    const zones = detectSilences(buf, DEFAULT_SILENCE)
    expect(zones.length).toBeGreaterThanOrEqual(1)
    expect(zones[0].start).toBeGreaterThanOrEqual(0.9)
    expect(zones[0].end).toBeLessThanOrEqual(3.1)
  })

  it('applySilenceCut découpe l’item en segments conservés et décale la suite (ripple)', async () => {
    const { newProject, addAudio, addClip, addTitle, applySilenceCut } = await import('../src/apps/trameflash/silences').then(m => m)
    const model = await import('../src/apps/trameflash/model')
    let p = model.newProject('x')
    p = model.addAudio(p, song) // 0..60
    p = { ...p, audio: [{ ...p.audio[0], start: 10, dur: 30, in: 5 }] }
    p = model.addClip(p, video) // 0..20
    p = model.addTitle(p)
    p = { ...p, titles: [{ ...p.titles[0], start: 45 }] }
    const q = (await import('../src/apps/trameflash/silences')).applySilenceCut(p, p.audio[0].id, [{ start: 10, end: 20 }])!
    expect(q).toBeTruthy()
    const segs = q.audio.filter((a) => a.in >= 5)
    expect(segs).toHaveLength(2) // [5..10] et [20..35]
    expect(segs[0].dur).toBeCloseTo(5)
    expect(segs[1].in).toBeCloseTo(20)
    expect(segs[1].start).toBeCloseTo(10 + 5)
    expect(q.titles[0].start).toBeCloseTo(45 - 10) // ripple -10s
    // rien à couper = null
    const none = (await import('../src/apps/trameflash/silences')).applySilenceCut(p, p.audio[0].id, [])
    expect(none).toBeNull()
  })
})

describe('trameflash V2c-e — variantes, zoom/flou, ducking', () => {
  it('createVariant : mêmes médias, ids neufs, format 9:16, parentId', async () => {
    const m = await import('../src/apps/trameflash/model')
    let p = m.addClip(m.addAudio(m.addTitle(m.newProject('long', '16:9')), song), video)
    const v = m.createVariant(p, 'court', '9:16')
    expect(v.parentId).toBe(p.id)
    expect(v.format).toBe('9:16')
    expect(v.clips[0].mediaId).toBe(p.clips[0].mediaId) // même source, pas de duplication
    expect(v.clips[0].id).not.toBe(p.clips[0].id)
    // indépendance : modifier la variante ne touche pas le parent
    const v2 = { ...v, clips: v.clips.map((c) => ({ ...c, dur: 1 })) }
    expect(p.clips[0].dur).toBe(20)
    expect(v2.clips[0].dur).toBe(1)
  })

  it('ducking : la musique baisse pendant une prise voice', async () => {
    const m = await import('../src/apps/trameflash/model')
    let p = m.newProject('x')
    p = m.addAudio(p, song)
    p = { ...p, audio: [{ ...p.audio[0], role: 'music', start: 0, dur: 30 }] }
    const voice = { id: 'voix', mediaId: 's1', start: 10, dur: 5, in: 0, volume: 1, fadeIn: 0, fadeOut: 0, role: 'voice' as const }
    p = { ...p, audio: [...p.audio, voice] }
    expect(m.musicGainAt(p, p.audio[0], 5)).toBe(0.8)
    expect(m.musicGainAt(p, p.audio[0], 12)).toBeCloseTo(0.8 * 0.25)
    expect(m.musicGainAt(p, p.audio[0], 20)).toBe(0.8)
    expect(m.duckRanges(p)).toEqual([{ start: 10, end: 15, depth: 0.75 }])
  })
})

describe('V3a — passerelles handoff vers Trameflash', () => {
  it('sendHandoff/list/consume + garde-fou de taille', async () => {
    const h = await import('../src/shared/handoff')
    localStorage.clear()
    const small = h.sendHandoff('trameflash', { fromApp: 'tres', name: 'a.svg', kind: 'image', mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,AAAA' })
    expect(small.stored).toBe(true)
    const big = h.sendHandoff('trameflash', { fromApp: 'klevet', name: 'gros.wav', kind: 'audio', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' + 'A'.repeat(h.HANDOFF_MAX_CHARS) })
    expect(big.stored).toBe(false)
    const list = h.listHandoffs('trameflash')
    expect(list).toHaveLength(2)
    expect(list[1].dataUrl).toBeUndefined()
    const got = h.consumeHandoff('trameflash', list[0].id)
    expect(got?.name).toBe('a.svg')
    expect(h.listHandoffs('trameflash')).toHaveLength(1)
    const blob = h.dataUrlToBlob('data:image/svg+xml;base64,PHN2Zz4=')
    expect(blob.type).toBe('image/svg+xml')
    localStorage.clear()
  })
})

describe('trameflash V3b — vitesse, styles de titres', () => {
  it('sourcePos applique la vitesse', async () => {
    const { sourcePos } = await import('../src/apps/trameflash/model')
    const c = { id: 'c', mediaId: 'v', start: 0, in: 2, dur: 10, speed: 2 }
    expect(sourcePos(c, 3)).toBe(8) // 2 + 3*2
    expect(sourcePos({ ...c, speed: undefined }, 3)).toBe(5)
    expect(sourcePos({ ...c, speed: 0.5 }, 4)).toBe(4)
  })

  it('styles de titres : save/list en kv', async () => {
    const store = await import('../src/apps/trameflash/store')
    await store.clearAllTables()
    expect(await store.listTitleStyles()).toEqual([])
    await store.saveTitleStyles([{ id: 's1', name: 'Gros titre', size: 96, color: '#fff', bg: null, x: 0.5, y: 0.8 }])
    const list = await store.listTitleStyles()
    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('Gros titre')
  })
})
