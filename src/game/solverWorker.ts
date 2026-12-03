// Solver Web Worker (#36): wires the message handler in solverHandler.ts to the worker scope.
import { createSolverHandler, type WorkerRequest, type WorkerResponse } from './solverHandler';

const handle = createSolverHandler((msg) => {
  (self as unknown as { postMessage(m: WorkerResponse): void }).postMessage(msg);
});

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  handle(e.data);
};
