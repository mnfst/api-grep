/**
 * A cache of what the TypeScript scan worked out from a project (a client's endpoint, a function's callers), cleared
 * whenever a chunk of a batch starts (`lang/typescript/chunks.ts`). Within a chunk it saves the checker the same
 * questions; across chunks it would let one chunk's answers depend on the chunks run before it in the same thread,
 * and a report must not depend on how chunks were spread over threads. Caches of the syntax alone (a file's
 * assignments, a function's returns) stay plain `WeakMap`s: they give the same answer whoever fills them.
 */
export class ChunkMemo<K extends object, V> {
  private map = new WeakMap<K, V>();

  constructor() {
    MEMOS.push(this);
  }

  get(key: K): V | undefined {
    return this.map.get(key);
  }

  set(key: K, value: V): this {
    this.map.set(key, value);
    return this;
  }

  clear(): void {
    this.map = new WeakMap();
  }
}

/** Every memo: module-level constants, made once. */
const MEMOS: { clear(): void }[] = [];

/** Forgets every `ChunkMemo`: the next chunk starts as if no other had run before it. */
export function clearChunkMemos(): void {
  for (const memo of MEMOS) memo.clear();
}
