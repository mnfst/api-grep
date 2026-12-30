const MIN_WIDTH = 80;
const MAX_WIDTH = 160;
/** A space on each side of a cell. */
const PADDING = 2;
const MAX_PROVIDER = 30;

/**
 * Column widths, padding included, for a table at most `width` wide (within 80 to 160): each column as wide as its
 * longest text (`natural`: line, method, provider, path, body), the path and the body sharing what is left when the
 * terminal is too narrow. The path keeps 60% at least, unless it needs less.
 */
export function fitColumns(natural: number[], width: number): number[] {
  const [line = 0, method = 0, provider = 0, path = 0, body = 0] = natural.map((n) => n + PADDING);
  const fixed = [line, method, Math.min(provider, MAX_PROVIDER + PADDING)];
  const borders = natural.length + 1;
  const room = Math.min(Math.max(width, MIN_WIDTH), MAX_WIDTH) - borders - fixed.reduce((a, b) => a + b, 0);
  if (path + body <= room) return [...fixed, path, body];
  const pathWidth = Math.min(path, Math.max(Math.floor(room * 0.6), room - body));
  return [...fixed, pathWidth, Math.min(body, room - pathWidth)];
}
