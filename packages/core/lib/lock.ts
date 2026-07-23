/**
 * Serializes git-mutating operations against the content repo so overlapping
 * MCP tool calls can't race and throw a `.git/index.lock` error. `key` exists
 * for a future multi-repo MCP server (each repo gets its own queue) — today
 * there's only ever one key in practice.
 *
 * `InProcessLock` is the only implementation. It's correct as long as the MCP
 * server runs as a single persistent process. If it's ever deployed as
 * multiple serverless instances, in-memory state stops being shared across
 * them — that's when an external-store-backed implementation of this same
 * interface (Redis or similar) becomes necessary. Not built now: there's
 * nothing to design against until a second implementation is actually
 * needed.
 */
export interface Lock {
  acquire<T>(key: string, fn: () => Promise<T> | T): Promise<T>;
}

export class InProcessLock implements Lock {
  private queues = new Map<string, Promise<unknown>>();

  acquire<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const run = previous.then(fn, fn);
    this.queues.set(
      key,
      run.catch(() => {}),
    );
    return run as Promise<T>;
  }
}
