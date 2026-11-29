export type {
  CellValue,
  Cell,
  Sheet,
  Workbook,
  CellStyle,
  Box,
  CfRule,
  CfOp,
  ChartObj,
  ViewState,
  BorderSpec,
  Borders
} from './logic'
export { colToIndex, indexToCol, keyOf, parseKey, isErr } from './logic'
import type { Cell } from './logic'
import { isErr as isErrV } from './logic'

export function cellDisplay(c: Cell | undefined): string {
  if (!c) return ''
  if (c.v !== undefined && c.v !== null && !isErrV(c.v)) return String(c.v)
  if (c.v !== undefined && isErrV(c.v)) return `#${c.v.e}`
  if (c.f) return `=${c.f}`
  return ''
}
