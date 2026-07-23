import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { InProcessLock } from './lock.ts';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('InProcessLock', () => {
  it('serializes operations on the same key in call order', async () => {
    const lock = new InProcessLock();
    const order: number[] = [];

    // Fire all three without awaiting individually — if the lock didn't
    // serialize them, the shorter delays would finish first and order
    // would come out scrambled instead of 1, 2, 3.
    const results = await Promise.all([
      lock.acquire('post-a', async () => {
        await delay(30);
        order.push(1);
      }),
      lock.acquire('post-a', async () => {
        await delay(10);
        order.push(2);
      }),
      lock.acquire('post-a', () => {
        order.push(3);
      }),
    ]);

    assert.deepEqual(order, [1, 2, 3]);
    assert.equal(results.length, 3);
  });

  it('does not block operations on a different key', async () => {
    const lock = new InProcessLock();
    const order: string[] = [];

    await Promise.all([
      lock.acquire('post-a', async () => {
        await delay(30);
        order.push('a');
      }),
      lock.acquire('post-b', () => {
        order.push('b');
      }),
    ]);

    // post-b has no reason to wait on post-a's slower operation.
    assert.deepEqual(order, ['b', 'a']);
  });

  it('propagates a rejection to the caller that queued it', async () => {
    const lock = new InProcessLock();
    await assert.rejects(
      lock.acquire('post-a', () => {
        throw new Error('boom');
      }),
      /boom/,
    );
  });

  it('does not jam the queue after a failed operation', async () => {
    const lock = new InProcessLock();

    await assert.rejects(
      lock.acquire('post-a', () => {
        throw new Error('boom');
      }),
    );

    // If the queue were stuck on the rejected promise, this would hang or
    // also reject instead of resolving with the real value.
    const result = await lock.acquire('post-a', () => 'still works');
    assert.equal(result, 'still works');
  });

  it('returns the value of a synchronous fn', async () => {
    const lock = new InProcessLock();
    const result = await lock.acquire('k', () => 42);
    assert.equal(result, 42);
  });
});
