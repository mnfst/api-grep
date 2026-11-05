import type { Callee } from "../types.js";

/**
 * Functions Nuxt and Nitro import into every file by themselves, declared only in the generated (and unscanned)
 * `.nuxt/` types: `$fetch` is ofetch's, `useFetch` and `useLazyFetch` Nuxt's (`ofetch.ts`).
 */
const AUTO_IMPORTS: Record<string, string> = { $fetch: "ofetch", useFetch: "nuxt", useLazyFetch: "nuxt" };

/** An undeclared name one of them is, as an import of its package. */
export function autoImported(name: string, chain: string[]): Callee | undefined {
  return Object.hasOwn(AUTO_IMPORTS, name) ? { package: AUTO_IMPORTS[name], importedName: name, chain } : undefined;
}
