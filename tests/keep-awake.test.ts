import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KeepAwake } from '../src/keep-awake.js';
import type { MouseResult } from '../src/keep-awake.js';

const moved: MouseResult = { status: 'moved', message: 'sent', app: 'Horizon', moved: true };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test('starts paused, waits the interval, counts movement and stops scheduling', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 0 });
  let calls = 0;
  const service = new KeepAwake(5, () => {}, async () => { calls++; return moved; });
  t.after(() => service.stop());
  assert.equal(service.snapshot.running, false);
  t.mock.timers.tick(10_000);
  assert.equal(calls, 0);
  service.start();
  service.start(); // Starting twice must not create duplicate timers.
  t.mock.timers.tick(4000);
  assert.equal(calls, 0);
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(calls, 1);
  assert.equal(service.snapshot.count, 1);
  service.stop();
  t.mock.timers.tick(60_000);
  assert.equal(calls, 1);
});

test('a skip is not counted and is retried without overlapping native processes', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 0 });
  let complete!: (result: MouseResult) => void;
  let calls = 0;
  const service = new KeepAwake(5, () => {}, () => {
    calls++;
    return new Promise(resolve => { complete = resolve; });
  });
  t.after(() => service.stop());
  service.start();
  t.mock.timers.tick(5000);
  t.mock.timers.tick(10_000);
  assert.equal(calls, 1);
  complete({ ...moved, status: 'waiting', moved: false });
  await flush();
  assert.equal(service.snapshot.count, 0);
  t.mock.timers.tick(1000);
  assert.equal(calls, 2);
  complete(moved);
  await flush();
  assert.equal(service.snapshot.count, 1);
});

test('pause aborts an in-flight helper and ignores its late result after resume', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 0 });
  let complete!: (result: MouseResult) => void;
  let signal!: AbortSignal;
  const service = new KeepAwake(5, () => {}, (_idle, receivedSignal) => {
    signal = receivedSignal;
    return new Promise(resolve => { complete = resolve; });
  });
  t.after(() => service.stop());
  service.start();
  t.mock.timers.tick(5000);
  service.stop();
  assert.equal(signal.aborted, true);
  service.start();
  complete(moved);
  await flush();
  assert.equal(service.snapshot.count, 0);
  assert.equal(service.snapshot.running, true);
  assert.equal(service.snapshot.remaining, 5);
});

for (const status of ['permission', 'error'] as const) {
  test(`${status} pauses instead of repeatedly invoking the helper`, async t => {
    t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 0 });
    let calls = 0;
    const service = new KeepAwake(5, () => {}, async () => {
      calls++;
      return { status, message: 'problem', app: '', moved: false };
    });
    t.after(() => service.stop());
    service.start();
    t.mock.timers.tick(5000);
    await flush();
    assert.equal(service.snapshot.running, false);
    assert.equal(service.snapshot.error, true);
    assert.equal(service.snapshot.message, 'problem');
    t.mock.timers.tick(60_000);
    assert.equal(calls, 1);
  });
}

test('process failures pause with a visible error', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 0 });
  const service = new KeepAwake(5, () => {}, async () => { throw new Error('helper failed'); });
  t.after(() => service.stop());
  service.start();
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(service.snapshot.running, false);
  assert.equal(service.snapshot.message, 'helper failed');
});

test('rejects unsafe or invalid intervals', () => {
  for (const seconds of [0, -1, 4, 3601, 5.5, NaN, Infinity]) {
    assert.throws(() => new KeepAwake(seconds, () => {}));
  }
});
