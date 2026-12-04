import encoderUrl from 'lamejs/lame.min.js?url'
import type { Mp3Encoder } from 'lamejs'

type Encoder = typeof Mp3Encoder
const browser = () => window as Window & { lamejs?: { Mp3Encoder: Encoder } }
let loading: Promise<Encoder> | undefined

export function loadMp3Encoder(): Promise<Encoder> {
  const available = browser().lamejs?.Mp3Encoder
  if (available) return Promise.resolve(available)
  loading ??= new Promise<Encoder>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = encoderUrl
    const fail = (): void => {
      script.remove()
      reject(new Error('Encodeur MP3 indisponible sur cet appareil'))
    }
    script.onload = () => {
      const encoder = browser().lamejs?.Mp3Encoder
      if (encoder) resolve(encoder)
      else fail()
    }
    script.onerror = fail
    document.head.appendChild(script)
  }).catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}
