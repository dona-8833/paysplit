/**
 * Diagonal "/" stripes used on progress fills: 3px lines of `line` every ~8.15px over `base`
 * (the design's 3px strokes, 5.76px apart on each axis).
 */
export function stripes(base: string, line: string) {
  return `repeating-linear-gradient(135deg, ${base} 0 5.15px, ${line} 5.15px 8.15px)`
}
