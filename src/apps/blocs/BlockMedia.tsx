import { useEffect, useState } from 'react'
import { loadMedia, storeMedia } from './media'
import type { Block } from './types'

const FILE_LIMIT = 8 * 1024 * 1024

function MediaPreview({ source, type, name }: { source: string; type: Block['type']; name: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let alive = true
    let blobUrl = ''
    setUrl('')
    if (source.startsWith('local:')) {
      void loadMedia(source, type === 'gallery').then((blob) => {
        if (!alive || !blob) return
        blobUrl = URL.createObjectURL(blob)
        setUrl(blobUrl)
      }).catch(() => {})
    } else if (/^data:(image\/(png|jpeg|gif|webp)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf);base64,/i.test(source)) {
      setUrl(source)
    }
    return () => {
      alive = false
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [source, type])
  if (!url) {
    return /^https?:\/\//i.test(source)
      ? <a href={source} target="_blank" rel="noreferrer">Ouvrir la référence externe</a>
      : <p>Média indisponible</p>
  }
  if (type === 'image' || type === 'gallery') return <img className="kn-image" src={url} alt={name} />
  if (type === 'audio') return <audio controls src={url} aria-label={name} />
  if (type === 'video') return <video controls src={url} aria-label={name} />
  return <a href={url} download={name}>{name}</a>
}

export default function BlockMedia({ block, update }: { block: Block; update: (patch: Partial<Block>) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const gallery = block.type === 'gallery'
  const sources = gallery ? block.srcs ?? [] : block.src ? [block.src] : []
  const accept = ['image', 'gallery'].includes(block.type) ? 'image/*' : block.type === 'pdf'
    ? 'application/pdf' : ['video', 'audio'].includes(block.type) ? `${block.type}/*` : undefined

  const importFiles = async (files: File[]) => {
    if (!files.length || busy) return
    setError('')
    if (files.some((file) => !file.size || file.size > FILE_LIMIT)) {
      setError('Choisis un fichier non vide de 8 Mo maximum.')
      return
    }
    if (accept && files.some((file) => accept.endsWith('/*') ? !file.type.startsWith(accept.slice(0, -1)) : file.type !== accept)) {
      setError('Ce fichier ne correspond pas au type du bloc.')
      return
    }
    setBusy(true)
    try {
      const loaded = await storeMedia(files)
      update(gallery ? { srcs: [...sources, ...loaded] } : { src: loaded[0], fileName: files[0].name, fileSize: files[0].size })
    } catch {
      setError('Impossible d’importer le fichier. Vérifie le format et l’espace disponible.')
    } finally { setBusy(false) }
  }

  return <div className="kn-media skouar-drop-zone" data-drop-target="" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
    event.preventDefault()
    const files = Array.from(event.dataTransfer.files)
    void importFiles(gallery ? files : files.slice(0, 1))
  }}>
    {sources.map((source, index) => <MediaPreview key={`${source}:${index}`} source={source} type={block.type} name={block.fileName || `Média ${index + 1}`} />)}
    <label>Déposer ou choisir un média <input type="file" accept={accept} multiple={gallery} disabled={busy} onChange={(event) => {
      const files = Array.from(event.target.files ?? [])
      event.target.value = ''
      void importFiles(files)
    }}/></label>
    {error && <p role="alert">{error}</p>}
  </div>
}
