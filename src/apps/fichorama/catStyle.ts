import { PALETTE } from '../../shared/ColorSwatches'

export const CAT_DEFAULT_ICONS = ['star', 'heart', 'film', 'book', 'gamepad', 'utensils', 'plane', 'music', 'camera', 'dumbbell', 'briefcase', 'gift']

export function defaultCatStyle(id: string): { icon: string; color: string } {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return { icon: CAT_DEFAULT_ICONS[h % CAT_DEFAULT_ICONS.length], color: PALETTE[h % PALETTE.length] }
}
