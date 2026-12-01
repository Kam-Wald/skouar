import { uid } from '../../shared/db'
import type { Board, Piste } from './model'
import { newDrawing } from './model'
import type { Drawing } from './model'

export function mediaInUse(board: Board, pistes: Piste[], mediaId: string): boolean {
  if (board.items.some((it) => it.kind === 'image' && it.mediaId === mediaId)) return true
  return pistes.some((p) => p.mediaIds.includes(mediaId))
}

export function createPisteData(name: string, drawingId: string, board: Board, refItemIds: string[], note: string): Piste {
  const mediaIds = refItemIds
    .map((id) => board.items.find((it) => it.id === id))
    .filter((it): it is import('./model').ImageItem => !!it && it.kind === 'image')
    .map((it) => it.mediaId)
  return { id: uid(), name, drawingId, refItemIds, mediaIds, note, createdAt: Date.now() }
}

export function newPisteDrawing(name: string): Drawing {
  return newDrawing(uid(), name, uid())
}

export function pisteRefs(board: Board, p: Piste): { id: string; label: string; mediaId?: string }[] {
  return p.refItemIds
    .map((id) => board.items.find((it) => it.id === id))
    .filter((it): it is NonNullable<typeof it> => !!it)
    .map((it) => ({
      id: it.id,
      label: it.kind === 'image' ? 'Image' : it.kind === 'note' ? `Note « ${it.text.slice(0, 20)} »` : it.kind === 'swatch' ? 'Nuancier' : it.kind === 'ref' ? `« ${it.title} »` : 'Élément',
      mediaId: it.kind === 'image' ? it.mediaId : undefined
    }))
}
