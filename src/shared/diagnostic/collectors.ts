import { SKOUAR_VERSION } from '../version'
import { readLastBackup, type CheckLine, type DiagCategory } from './model'

const push = (lines: CheckLine[], l: CheckLine): void => {
  lines.push(l)
}

function parseUA(ua: string): { os: string; browser: string } {
  let os = 'Système non identifié'
  if (/Windows NT 10/.test(ua)) os = 'Windows 10/11'
  else if (/Windows NT/.test(ua)) os = 'Windows'
  else if (/Mac OS X/.test(ua)) os = 'macOS'
  else if (/Android/.test(ua)) os = 'Android'
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS / iPadOS'
  else if (/Linux/.test(ua)) os = 'Linux'
  let browser = 'Navigateur non identifié'
  if (/Edg\//.test(ua)) browser = 'Microsoft Edge'
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera'
  else if (/Chrome\//.test(ua)) browser = 'Chrome / Chromium'
  else if (/Firefox\//.test(ua)) browser = 'Firefox'
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = 'Safari'
  return { os, browser }
}

export function collectAppOffline(): DiagCategory {
  const lines: CheckLine[] = []
  push(lines, { id: 'version', label: 'Version de Skouar', value: SKOUAR_VERSION, status: 'verified' })

  let mode = 'Onglet navigateur'
  let modeStatus: CheckLine['status'] = 'verified'
  try {
    const standalone =
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (standalone) mode = 'Application installée (PWA)'
  } catch {
    modeStatus = 'unavailable'
  }
  push(lines, { id: 'mode', label: "Mode d'ouverture observé", value: mode, status: modeStatus })

  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null
  if (!sw) {
    push(lines, { id: 'sw', label: 'Service worker', value: 'Non disponible dans ce navigateur', status: 'unavailable', detail: 'La préparation hors ligne n’est pas possible ici ; un onglet navigateur suffit pour l’usage courant.' })
  } else {
    push(lines, { id: 'sw', label: 'Service worker', value: sw.controller ? 'Actif — la page est actuellement contrôlée' : 'Présent mais la page n’est pas encore contrôlée', status: sw.controller ? 'verified' : 'to-check', action: sw.controller ? undefined : 'Recharger l’application' })
  }

  let onlineLabel = 'Non indiqué'
  let onlineStatus: CheckLine['status'] = 'unavailable'
  try {
    onlineLabel = navigator.onLine ? 'En ligne (indication du navigateur)' : 'Hors ligne (indication du navigateur)'
    onlineStatus = 'verified'
  } catch {
    // navigator.onLine indisponible
  }
  push(lines, {
    id: 'online',
    label: 'Connexion',
    value: onlineLabel,
    status: onlineStatus,
    detail: 'Indication fournie par le navigateur — aucun appel externe n’est effectué. Vérification manuelle : passe en mode avion, recharge Skouar, puis ouvre l’appli concernée.'
  })

  return { id: 'offline', title: 'Skouar et fonctionnement hors ligne', icon: '🌐', lines }
}

export async function collectAppOfflineAsync(): Promise<DiagCategory> {
  const base = collectAppOffline()
  const lines = base.lines
  const swIdx = lines.findIndex((l) => l.id === 'sw')
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      const precacheKeys = 'caches' in window ? await caches.keys() : []
      const precache = precacheKeys.find((k) => k.includes('precache'))
      let swLine: CheckLine
      if (reg?.active && navigator.serviceWorker.controller && precache) {
        swLine = { id: 'sw', label: 'Service worker', value: 'App prête hors ligne — ressources pré-cachées présentes', status: 'verified', detail: 'Le pré-cache PWA est présent. Les modules chargés à la demande sont aussi mis en cache après leur premier usage.' }
      } else if (reg?.active) {
        swLine = { id: 'sw', label: 'Service worker', value: 'Service worker actif, ressources hors ligne non vérifiées', status: 'to-check', detail: 'Un service worker actif ne garantit pas à lui seul que toutes les applis et modules différés sont disponibles hors ligne.', action: 'Ouvrir chaque appli une fois en ligne, puis tester en mode avion' }
      } else {
        swLine = { id: 'sw', label: 'Service worker', value: reg ? 'Enregistré mais pas encore actif' : 'Non enregistré', status: 'to-check', action: 'Recharger l’application pour terminer la préparation hors ligne' }
      }
      if (swIdx >= 0) lines[swIdx] = swLine
      else lines.push(swLine)
    } catch {
      if (swIdx >= 0) lines[swIdx] = { id: 'sw', label: 'Service worker', value: 'État illisible', status: 'unavailable' }
    }
  }
  return { ...base, lines }
}

export async function collectStorage(): Promise<DiagCategory> {
  const lines: CheckLine[] = []

  let idb: CheckLine
  try {
    idb = { id: 'idb', label: 'IndexedDB (données des applis)', value: typeof indexedDB !== 'undefined' && !!indexedDB ? 'Disponible' : 'Indisponible', status: typeof indexedDB !== 'undefined' && !!indexedDB ? 'verified' : 'unavailable', detail: 'Test d’écriture déclenché séparément (bouton dans « Choisir un problème »).' }
  } catch {
    idb = { id: 'idb', label: 'IndexedDB (données des applis)', value: 'Indisponible', status: 'unavailable' }
  }
  push(lines, idb)

  let ls: CheckLine
  try {
    localStorage.getItem('__skouar_probe__')
    ls = { id: 'ls', label: 'localStorage (réglages)', value: 'Disponible', status: 'verified' }
  } catch {
    ls = { id: 'ls', label: 'localStorage (réglages)', value: 'Indisponible', status: 'unavailable', detail: 'Vérifie que tu utilises le bon profil navigateur (les données d’un profil privé ou d’un autre navigateur ne sont pas partagées).' }
  }
  push(lines, ls)

  const est = (navigator as Navigator & { storage?: StorageManager }).storage
  if (est && typeof est.estimate === 'function') {
    try {
      const e = await est.estimate()
      if (typeof e.quota === 'number' && typeof e.usage === 'number' && e.quota > 0) {
        const dispo = e.quota - e.usage
        push(lines, { id: 'quota', label: 'Stockage disponible pour Skouar dans ce navigateur', value: `≈ ${Math.round(dispo / 1048576)} Mo libres sur ≈ ${Math.round(e.quota / 1048576)} Mo`, status: 'verified', estimated: true, detail: 'Budget de stockage de l’origine Web (estimé), distinct de l’espace libre sur le disque ou le téléphone.' })
      } else {
        push(lines, { id: 'quota', label: 'Stockage disponible pour Skouar dans ce navigateur', value: 'Non fourni par ce navigateur', status: 'unavailable', estimated: true })
      }
    } catch {
      push(lines, { id: 'quota', label: 'Stockage disponible pour Skouar dans ce navigateur', value: 'Estimation illisible', status: 'unavailable', estimated: true })
    }
  } else {
    push(lines, { id: 'quota', label: 'Stockage disponible pour Skouar dans ce navigateur', value: 'Non fourni par ce navigateur', status: 'unavailable', estimated: true })
  }

  if (est && typeof est.persisted === 'function') {
    try {
      const p = await est.persisted()
      push(lines, p
        ? { id: 'persist', label: 'Stockage déclaré persistant', value: 'Oui — le navigateur s’engage à conserver les données', status: 'verified', detail: 'Une sauvegarde exportée (ZIP) reste le moyen sûr de récupérer tes données dans un autre profil ou sur un autre appareil.' }
        : { id: 'persist', label: 'Stockage déclaré persistant', value: 'Non déclaré persistant', status: 'to-check', detail: 'Le navigateur peut libérer les données en cas de pression mémoire. Exporte une sauvegarde ZIP régulièrement.', action: 'Exporter une sauvegarde régulièrement' })
    } catch {
      push(lines, { id: 'persist', label: 'Stockage déclaré persistant', value: 'Statut indisponible', status: 'unavailable' })
    }
  } else {
    push(lines, { id: 'persist', label: 'Stockage déclaré persistant', value: 'Statut indisponible', status: 'unavailable', detail: 'Exporte une sauvegarde ZIP pour transférer tes données vers un autre profil ou appareil.' })
  }

  const last = readLastBackup()
  push(lines, last
    ? { id: 'last-backup', label: 'Dernière sauvegarde générée', value: new Date(last).toLocaleString('fr-FR'), status: 'verified', detail: 'Un téléchargement déclenché ne prouve pas que le fichier est encore présent sur l’appareil.' }
    : { id: 'last-backup', label: 'Dernière sauvegarde générée', value: 'Aucune sauvegarde exportée enregistrée dans cette session navigateur', status: 'not-tested', action: 'Exporter une sauvegarde depuis l’onglet Général' })

  return { id: 'storage', title: 'Stockage local et sauvegardes', icon: '💾', lines }
}

export function deviceMeta(): { mode: string; browser: string; os: string } {
  let mode = 'Onglet navigateur'
  try {
    const standalone =
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (standalone) mode = 'Application installée (PWA)'
  } catch {
    // mode non distinguable
  }
  const { os, browser } = parseUA(navigator.userAgent ?? '')
  return { mode, browser, os }
}

export function collectDevice(): DiagCategory {
  const lines: CheckLine[] = []
  const ua = navigator.userAgent ?? ''
  const { os, browser } = parseUA(ua)
  push(lines, { id: 'os', label: 'Famille du système', value: os, status: 'verified', estimated: true, detail: 'Déduit de la chaîne envoyée par le navigateur (indicatif).' })
  push(lines, { id: 'browser', label: 'Famille du navigateur', value: browser, status: 'verified', estimated: true, detail: 'La version exacte du navigateur n’est pas toujours identifiable ; les pilotes, la RAM exacte, l’état des disques et les températures nécessitent les outils système de l’appareil.' })

  try {
    push(lines, { id: 'screen', label: "Zone d'affichage", value: `${window.screen?.width ?? '?'}×${window.screen?.height ?? '?'} px — fenêtre ${window.innerWidth}×${window.innerHeight} px`, status: 'verified' })
    push(lines, { id: 'dpr', label: 'Densité de pixels', value: `×${window.devicePixelRatio ?? 1}`, status: 'verified' })
    const orient = String(window.screen?.orientation?.type ?? (window.innerWidth > window.innerHeight ? 'landscape' : 'portrait'))
    push(lines, { id: 'orient', label: 'Orientation', value: orient.startsWith('portrait') ? 'Portrait' : 'Paysage', status: 'verified' })
  } catch {
    push(lines, { id: 'screen', label: "Zone d'affichage", value: 'Indisponible', status: 'unavailable' })
  }

  const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints ?? 0) > 0
  push(lines, { id: 'touch', label: 'Interactions tactiles', value: touch ? `Prises en charge (${navigator.maxTouchPoints ?? 1} point(s) max)` : 'Non détectées', status: 'verified' })

  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (typeof mem === 'number') push(lines, { id: 'mem', label: 'Mémoire estimée exposée au navigateur', value: `≈ ${mem} Go`, status: 'verified', estimated: true, detail: 'Valeur arrondie/limitée par le navigateur — aucun diagnostic de panne ne découle de ce chiffre seul.' })
  else push(lines, { id: 'mem', label: 'Mémoire estimée', value: 'Non fournie', status: 'unavailable', estimated: true })

  const cores = (navigator as Navigator & { hardwareConcurrency?: number }).hardwareConcurrency
  if (typeof cores === 'number') push(lines, { id: 'cores', label: 'Processeurs logiques exposés', value: `${cores}`, status: 'verified', estimated: true })
  else push(lines, { id: 'cores', label: 'Processeurs logiques exposés', value: 'Non fourni', status: 'unavailable' })

  let canvas2d = 'Non testé'
  try {
    canvas2d = document.createElement('canvas').getContext('2d') ? 'Disponible' : 'Échec du test'
  } catch {
    canvas2d = 'Échec du test'
  }
  push(lines, { id: 'canvas2d', label: 'Canvas 2D', value: canvas2d, status: canvas2d === 'Disponible' ? 'verified' : 'unavailable', detail: canvas2d === 'Disponible' ? 'Utilisé par Tres, Tassou (aperçus), Skeud.' : 'Si ce test échoue, les applis de dessin/conversion d’images (Tres, Tassou, Skeud) peuvent être concernées.' })

  let webgl = 'Non testé'
  try {
    webgl = document.createElement('canvas').getContext('webgl') ? 'Disponible' : 'Non disponible'
  } catch {
    webgl = 'Non disponible'
  }
  push(lines, { id: 'webgl', label: 'WebGL', value: webgl, status: webgl === 'Disponible' ? 'verified' : 'unavailable', detail: 'Certains rendus avancés de Skeud/Marge peuvent en dépendre selon le navigateur et ses réglages.' })

  return { id: 'device', title: 'Appareil, système et affichage', icon: '🖥️', lines }
}

const AUDIO_PROBES: [string, string][] = [
  ['MP3 (conteneur + codec)', 'audio/mpeg'],
  ['M4A / AAC', 'audio/mp4; codecs="mp4a.40.2"'],
  ['OGG Vorbis', 'audio/ogg; codecs="vorbis"'],
  ['OGG Opus', 'audio/ogg; codecs="opus"'],
  ['WAV', 'audio/wav'],
  ['FLAC', 'audio/flac']
]

const VIDEO_PROBES: [string, string][] = [
  ['MP4 / H.264', 'video/mp4; codecs="avc1.42E01E"'],
  ['MP4 / H.265', 'video/mp4; codecs="hev1.1.6.L93.B0"'],
  ['WebM / VP9', 'video/webm; codecs="vp9"'],
  ['OGG Theora', 'video/ogg; codecs="theora"']
]

const IMAGE_PROBES: [string, string][] = [
  ['PNG', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='],
  ['JPEG', 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwA//9k='],
  ['WebP', 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'],
  ['GIF', 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='],
  ['AVIF', 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxVm00RDBJbWFnZQAAAAABbWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADXBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAAAAA==']
]

function canPlay(mime: string): boolean {
  try {
    const v = document.createElement('video')
    const r = v.canPlayType(mime)
    return r === 'probably' || r === 'maybe'
  } catch {
    return false
  }
}

async function imageDecodable(dataUrl: string): Promise<boolean> {
  try {
    return await Promise.race([
      new Promise<boolean>((res) => {
        const img = new Image()
        img.onload = () => res(img.width > 0)
        img.onerror = () => res(false)
        img.src = dataUrl
      }),
      new Promise<boolean>((res) => setTimeout(() => res(false), 2000))
    ])
  } catch {
    return false
  }
}

export async function collectMedia(): Promise<DiagCategory> {
  const lines: CheckLine[] = []

  for (const [label, mime] of AUDIO_PROBES) {
    push(lines, { id: `audio-${mime}`, label: `Audio — ${label}`, value: canPlay(mime) ? 'Lecture déclarée' : 'Non déclaré', status: canPlay(mime) ? 'verified' : 'unavailable', detail: canPlay(mime) ? 'Prise en charge déclarée par le navigateur (conteneur + codec). Une lecture possible ne garantit pas une conversion possible.' : undefined })
  }
  for (const [label, mime] of VIDEO_PROBES) {
    push(lines, { id: `video-${mime}`, label: `Vidéo — ${label}`, value: canPlay(mime) ? 'Lecture déclarée' : 'Non déclaré', status: canPlay(mime) ? 'verified' : 'unavailable' })
  }

  const imgResults = await Promise.all(IMAGE_PROBES.map(async ([label, url]) => [label, await imageDecodable(url)] as const))
  for (const [label, ok] of imgResults) {
    push(lines, { id: `img-${label}`, label: `Image — décodage ${label}`, value: ok ? 'Décodage vérifié' : 'Décodage non confirmé', status: ok ? 'verified' : 'unavailable', detail: label === 'AVIF' ? 'Le décodage AVIF varie selon le navigateur ; Tassou l’indique comme indisponible quand c’est le cas.' : undefined })
  }

  try {
    const { detectCaps } = await import('../../apps/tassou/caps')
    const caps = await detectCaps()
    push(lines, { id: 'caps-webp', label: 'Tassou — encodage WebP', value: caps.webpEncode ? 'Disponible' : 'Indisponible sur cet appareil', status: caps.webpEncode ? 'verified' : 'unavailable' })
    push(lines, { id: 'caps-mp3', label: 'Tassou — encodage MP3', value: caps.mp3Encode ? 'Disponible' : 'Indisponible sur cet appareil', status: caps.mp3Encode ? 'verified' : 'unavailable' })
    push(lines, { id: 'caps-heic', label: 'Tassou — décodage HEIC', value: caps.heicDecode ? 'Disponible (décodeur local)' : 'Indisponible sur cet appareil', status: caps.heicDecode ? 'verified' : 'unavailable' })
    push(lines, { id: 'caps-avif', label: 'Tassou — décodage AVIF', value: caps.avifDecode ? 'Disponible' : 'Indisponible sur cet appareil', status: caps.avifDecode ? 'verified' : 'unavailable' })
  } catch {
    push(lines, { id: 'caps', label: 'Tassou — capacités de conversion', value: 'Non récupérées', status: 'unavailable' })
  }

  const w = window as Window & { showOpenFilePicker?: unknown; showSaveFilePicker?: unknown }
  push(lines, { id: 'pick-open', label: 'Ouvrir un fichier (sélecteur avancé)', value: typeof w.showOpenFilePicker === 'function' ? 'Disponible' : 'Absent — parcours standard : boîte de dialogue du navigateur', status: typeof w.showOpenFilePicker === 'function' ? 'verified' : 'unavailable' })
  push(lines, { id: 'pick-save', label: 'Enregistrer un fichier (sélecteur avancé)', value: typeof w.showSaveFilePicker === 'function' ? 'Disponible' : 'Absent — parcours standard : téléchargement du navigateur', status: typeof w.showSaveFilePicker === 'function' ? 'verified' : 'unavailable' })

  const perms = (navigator as Navigator & { permissions?: Permissions }).permissions
  for (const name of ['camera', 'microphone'] as const) {
    const label = name === 'camera' ? 'Caméra' : 'Micro'
    if (!perms || typeof perms.query !== 'function') {
      push(lines, { id: `perm-${name}`, label: `Permission ${label.toLowerCase()} (état connu)`, value: 'Non interrogeable sans demande', status: 'not-tested', detail: 'Le fonctionnement physique du périphérique reste à tester via « Choisir un problème ».' })
      continue
    }
    try {
      const st = await perms.query({ name: name as PermissionName })
      const map: Record<string, CheckLine> = {
        granted: { id: `perm-${name}`, label: `Permission ${label.toLowerCase()} (état connu)`, value: 'Accordée', status: 'verified', detail: 'Autorisation accordée ne prouve pas que le périphérique physique fonctionne — voir les tests guidés.' },
        denied: { id: `perm-${name}`, label: `Permission ${label.toLowerCase()} (état connu)`, value: 'Refusée', status: 'denied', action: 'Autoriser dans les réglages du navigateur, puis relancer le test guidé' },
        prompt: { id: `perm-${name}`, label: `Permission ${label.toLowerCase()} (état connu)`, value: 'Pas encore demandée', status: 'not-tested', action: 'Lancer le test guidé pour demander l’autorisation' }
      }
      push(lines, map[st.state] ?? { id: `perm-${name}`, label: `Permission ${label.toLowerCase()} (état connu)`, value: `État : ${st.state}`, status: 'unavailable' })
    } catch {
      push(lines, { id: `perm-${name}`, label: `Permission ${label.toLowerCase()} (état connu)`, value: 'Non interrogeable ici', status: 'unavailable', detail: 'Certains navigateurs refusent cette requête — le test guidé demandera l’autorisation explicitement.' })
    }
  }

  return { id: 'media', title: 'Fichiers et compatibilité multimédia', icon: '🎞️', lines }
}

export async function collectAll(): Promise<DiagCategory[]> {
  const [offline, storage, media] = await Promise.all([collectAppOfflineAsync(), collectStorage(), collectMedia()])
  return [offline, storage, collectDevice(), media]
}
