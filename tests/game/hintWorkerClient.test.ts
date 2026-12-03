// #84: worker failures fall back to main-thread hints instead of hanging.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileLevel, type BoardState, type Move } from '../../src/engine';
import { WorkerHints, type WorkerLike } from '../../src/game/hintWorkerClient';
import { hintFor, LocalHints, type HintSource } from '../../src/game/hints';
import {
  createSolverHandler,
  type WorkerRequest,
  type WorkerResponse,
} from '../../src/game/solverHandler';
import { readCatalogue, readPacks } from '../../src/gen/data';
import { tick } from './fakeView';

const catalogue = readCatalogue();
const level = readPacks()[0]?.levels[0];
if (!level) throw new Error('no levels');
const cl = compileLevel(level, catalogue);
const start: BoardState = cl.start.slice();
const best = hintFor(cl, start);

class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  sent: WorkerRequest[] = [];
  terminated = false;
  postMessage(msg: WorkerRequest): void {
    this.sent.push(msg);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(msg: WorkerResponse): void {
    this.onmessage?.({ data: msg } as MessageEvent<WorkerResponse>);
  }
  crash(): void {
    this.onerror?.(new Event('error', { cancelable: true }) as ErrorEvent);
  }
  hintIds(): number[] {
    return this.sent.flatMap((m) => (m.type === 'hint' ? [m.reqId] : []));
  }
}

function setup() {
  const worker = new FakeWorker();
  let built = 0;
  const fallback = (): HintSource => {
    built++;
    return new LocalHints(new Map([[cl.id, cl]]));
  };
  const hints = new WorkerHints(worker, (id) => (id === level?.id ? level : undefined), fallback);
  return { worker, hints, built: () => built };
}

describe('WorkerHints (#84)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes worker answers through and builds no fallback', async () => {
    const { worker, hints, built } = setup();
    const p = hints.hint(cl.id, start);
    expect(worker.sent[0]).toMatchObject({ type: 'load' });
    const move: Move = { kind: 'exit' };
    worker.reply({ type: 'hint', reqId: worker.hintIds()[0] ?? 0, move });
    await expect(p).resolves.toEqual(move);
    expect(built()).toBe(0);
  });

  it('a worker crash answers pending and later hints on the main thread', async () => {
    const { worker, hints } = setup();
    const a = hints.hint(cl.id, start);
    const b = hints.hint(cl.id, start);
    worker.crash();
    await expect(a).resolves.toEqual(best);
    await expect(b).resolves.toEqual(best);
    expect(worker.terminated).toBe(true);
    expect(hints.usingWorker).toBe(false);
    const sent = worker.sent.length;
    await expect(hints.hint(cl.id, start)).resolves.toEqual(best);
    expect(worker.sent).toHaveLength(sent);
  });

  it('a message error counts as a crash', async () => {
    const { worker, hints } = setup();
    const a = hints.hint(cl.id, start);
    worker.onmessageerror?.(new MessageEvent('messageerror'));
    await expect(a).resolves.toEqual(best);
    expect(hints.usingWorker).toBe(false);
  });

  it('one failed request goes to the fallback; the worker keeps answering the rest', async () => {
    const { worker, hints } = setup();
    const a = hints.hint(cl.id, start);
    const b = hints.hint(cl.id, start);
    const [ia, ib] = worker.hintIds();
    worker.reply({ type: 'hint', reqId: ia ?? 0, move: null, error: 'boom' });
    worker.reply({ type: 'hint', reqId: ib ?? 0, move: { kind: 'exit' } });
    await expect(a).resolves.toEqual(best);
    await expect(b).resolves.toEqual({ kind: 'exit' });
    expect(hints.usingWorker).toBe(true);
  });
});

describe('solver worker handler (#84)', () => {
  function handler() {
    const out: WorkerResponse[] = [];
    const later: (() => void)[] = [];
    const handle = createSolverHandler(
      (m) => out.push(m),
      (f) => later.push(f),
    );
    return { out, later, handle };
  }

  it('answers hints for a loaded level, before and after the analysis', async () => {
    const { out, later, handle } = handler();
    handle({ type: 'load', level });
    handle({ type: 'hint', reqId: 1, levelId: cl.id, state: Array.from(start) });
    later.forEach((f) => {
      f();
    });
    handle({ type: 'hint', reqId: 2, levelId: cl.id, state: Array.from(start) });
    await tick();
    expect(out.filter((m) => m.type === 'hint')).toEqual([
      { type: 'hint', reqId: 1, move: best },
      { type: 'hint', reqId: 2, move: best },
    ]);
    expect(out.some((m) => m.type === 'ready')).toBe(true);
  });

  it('a bad level or an unknown one gets an error reply, not silence or a throw', () => {
    const { out, handle } = handler();
    expect(() => {
      handle({ type: 'load', level: { id: 'broken' } });
    }).not.toThrow();
    handle({ type: 'hint', reqId: 7, levelId: 'broken', state: [] });
    expect(out).toEqual([
      { type: 'hint', reqId: 7, move: null, error: expect.stringContaining('broken') as string },
    ]);
  });
});
