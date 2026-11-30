export function beep(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ac = new AC()
    const play = (f: number, t0: number): void => {
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.connect(g)
      g.connect(ac.destination)
      o.frequency.value = f
      g.gain.setValueAtTime(0.12, ac.currentTime + t0)
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t0 + 0.3)
      o.start(ac.currentTime + t0)
      o.stop(ac.currentTime + t0 + 0.32)
    }
    play(880, 0)
    play(1174, 0.18)
  } catch {
  }
}

export function notifyOS(title: string): void {
  try {
    if ('Notification' in window && Notification.permission === 'granted') new Notification(title)
  } catch {
  }
}

export async function askNotifPermission(): Promise<void> {
  try {
    await Notification.requestPermission()
  } catch {
  }
}

export type NoiseKind = 'brown' | 'pink' | 'white'

export function startNoise(kind: NoiseKind, volume: number): (() => void) | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    const ac = new AC()
    const len = 2 * ac.sampleRate
    const buf = ac.createBuffer(1, len, ac.sampleRate)
    const data = buf.getChannelData(0)
    let last = 0
    let b0 = 0
    let b1 = 0
    let b2 = 0
    let b3 = 0
    let b4 = 0
    let b5 = 0
    let b6 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'white') {
        data[i] = w * 0.6
      } else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856
        b4 = 0.55 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.016898
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
      } else {
        last = (last + 0.02 * w) / 1.02
        data[i] = last * 3.5
      }
    }
    const src = ac.createBufferSource()
    src.buffer = buf
    src.loop = true
    const filt = ac.createBiquadFilter()
    filt.type = 'lowpass'
    filt.frequency.value = kind === 'brown' ? 320 : kind === 'pink' ? 900 : 20000
    const g = ac.createGain()
    g.gain.value = Math.min(1, Math.max(0, volume)) * 0.4
    src.connect(filt)
    filt.connect(g)
    g.connect(ac.destination)
    src.start()
    return () => {
      try {
        src.stop()
      } catch {
        // ignore
      }
      void ac.close().catch(() => {})
    }
  } catch {
    return null
  }
}
