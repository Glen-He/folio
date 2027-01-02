import { AsyncLocalStorage } from "node:async_hooks";

type Execution = {
  requestId?: string;
  route?: string;
  runId?: string;
  task?: string;
  operationFingerprint?: string;
};
const execution = new AsyncLocalStorage<Execution>();

export function currentExecution() {
  return execution.getStore();
}

export function withExecution<T>(fields: Execution, run: () => T): T {
  return execution.run({ ...execution.getStore(), ...fields }, run);
}
