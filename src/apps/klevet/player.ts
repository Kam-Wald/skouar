export interface PlayRange {
  start: number
  end: number
}

/**
 * Moteur de lecture WebAudio : une seule source active, lecture éventuellement
 * bouclée sur une plage. Le temps est lu sur ctx.currentTime pour rester stable.
 */
export class AudioPlayer {
  private ctx: AudioContext | null = null
  private src: AudioBufferSourceNode | null = null
  private gain: GainNode | null = null
  private startedAt = 0
  private startOffset = 0
  private range: PlayRange | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private onPos: ((t: number) => void) | null = null
  private onEnded: (() => void) | null = null
  private buffer: AudioBuffer | null = null

  attach(buffer: AudioBuffer): void {
    this.detach()
    this.buffer = buffer
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) throw new Error('Web Audio indisponible sur cet appareil')
    this.ctx = new Ctx()
    this.gain = this.ctx.createGain()
    this.gain.connect(this.ctx.destination)
  }

  detach(): void {
    this.stopTimer()
    if (this.src) {
      try {
        this.src.onended = null
        this.src.stop()
      } catch {
        // déjà arrêté
      }
      this.src.disconnect()
      this.src = null
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
      this.gain = null
    }
    this.buffer = null
    this.range = null
  }

  get duration(): number {
    return this.buffer?.duration ?? 0
  }

  isPlaying(): boolean {
    return this.src !== null
  }

  position(): number {
    if (!this.ctx || !this.src) return this.startOffset
    return this.startOffset + (this.ctx.currentTime - this.startedAt)
  }

  onPosition(cb: (t: number) => void): void {
    this.onPos = cb
  }

  onEndedFn(cb: () => void): void {
    this.onEnded = cb
  }

  /** gain de monitoring (comparaison à niveau rapproché) — n'affecte pas les exports */
  setMonitorGain(g: number): void {
    if (this.gain) this.gain.gain.value = g
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  play(from = 0, range: PlayRange | null = null): void {
    if (!this.ctx || !this.buffer || !this.gain) return
    void this.ctx.resume().catch(() => {})
    this.stopTimer()
    if (this.src) {
      try {
        this.src.onended = null
        this.src.stop()
      } catch {
        // ignore
      }
      this.src.disconnect()
      this.src = null
    }
    const dur = this.buffer.duration
    const start = Math.max(0, Math.min(from, dur))
    const end = range ? Math.min(range.end, dur) : dur
    const src = this.ctx.createBufferSource()
    src.buffer = this.buffer
    src.loop = range !== null
    if (range) {
      src.loopStart = Math.max(0, Math.min(range.start, dur))
      src.loopEnd = Math.max(src.loopStart + 0.01, end)
    }
    src.connect(this.gain)
    src.start(0, start, range ? undefined : dur - start)
    this.src = src
    this.startedAt = this.ctx.currentTime
    this.startOffset = start
    this.range = range
    src.onended = () => {
      if (this.src === src) {
        this.src = null
        this.stopTimer()
        this.onEnded?.()
      }
    }
    this.timer = setInterval(() => {
      const p = this.position()
      if (this.range && p >= this.range.end - 0.02) {
        this.onPos?.(this.range.start)
      } else {
        this.onPos?.(Math.min(p, dur))
      }
    }, 50)
  }

  pause(): void {
    if (!this.ctx || !this.src) return
    const p = this.position()
    this.stopTimer()
    try {
      this.src.onended = null
      this.src.stop()
    } catch {
      // ignore
    }
    this.src.disconnect()
    this.src = null
    this.startOffset = p
    this.onPos?.(p)
  }

  seek(t: number): void {
    const wasPlaying = this.src !== null
    const range = this.range
    const off = Math.max(0, Math.min(t, this.duration))
    if (wasPlaying) {
      this.play(off, range)
    } else {
      this.startOffset = off
      this.onPos?.(off)
    }
  }

  stop(): void {
    this.pause()
    this.startOffset = 0
    this.range = null
    this.onPos?.(0)
  }
}
