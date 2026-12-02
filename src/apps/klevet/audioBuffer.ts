let shared: OfflineAudioContext | null = null

export function pcmToBuffer(channels: Float32Array[], rate: number): AudioBuffer {
  if (!shared) shared = new OfflineAudioContext(1, 1, 44100)
  const b = shared.createBuffer(Math.max(1, channels.length), Math.max(1, channels[0]?.length ?? 1), rate)
  channels.forEach((c, i) => {
    if (i < b.numberOfChannels) b.copyToChannel(c as Float32Array<ArrayBuffer>, i)
  })
  return b
}
