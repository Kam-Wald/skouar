declare module 'culori' {
  export interface CuloriColor {
    mode: string
    [key: string]: unknown
  }
  export function parse(color: string | CuloriColor): CuloriColor | undefined
  export function formatHex(color: CuloriColor): string
  export function oklch(color: CuloriColor): CuloriColor & { l?: number; c?: number; h?: number }
  export function clampChroma(color: CuloriColor, mode?: string): CuloriColor
  export function converter(mode: string): (color: CuloriColor) => CuloriColor & { r?: number; g?: number; b?: number } | undefined
}
