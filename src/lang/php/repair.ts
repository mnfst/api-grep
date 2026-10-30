/**
 * Rewrites of valid PHP the grammar does not parse, each the same length (no position moves); tried only on a file
 * that does not parse as written, and kept only when the rewrite parses:
 * - a typed class constant (PHP 8.3, `public const string NAME = 'x'`): the type is blanked;
 * - `readonly` before the visibility (`readonly public string $path`): the two words are swapped.
 */

const TYPE = String.raw`\??[A-Za-z_\\][\w\\]*`;
const TYPED_CONST = new RegExp(String.raw`\bconst\s+(${TYPE}(?:\s*[|&]\s*${TYPE})*)(?=\s+[A-Za-z_]\w*\s*=)`, "g");
const READONLY_FIRST = /\breadonly(\s+)(public|protected|private)\b/g;

export function repairPhp(text: string): string {
  return text
    .replace(TYPED_CONST, (m, type: string) => m.slice(0, m.length - type.length) + " ".repeat(type.length))
    .replace(READONLY_FIRST, (_m, space: string, visibility: string) => `${visibility}${space}readonly`);
}
