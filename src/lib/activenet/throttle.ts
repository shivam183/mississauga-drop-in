/**
 * Limits how hard we hit the City's servers: request starts are spaced at
 * least `minIntervalMs` apart, and at most `maxConcurrent` run at once. A
 * task that waits longer than `maxWaitMs` for its turn fails instead of
 * running, so a flood of requests can't queue work without end.
 */
export interface Throttle {
  run<T>(task: () => Promise<T>): Promise<T>;
}

export interface ThrottleOptions {
  /** Minimum gap between two request starts. Default 500 ms (2 per second). */
  minIntervalMs?: number;
  /** Maximum requests in flight. Default 4. */
  maxConcurrent?: number;
  /** Longest a task may wait for its turn before it fails. Default 30 s. */
  maxWaitMs?: number;
}

export function createThrottle({
  minIntervalMs = 500,
  maxConcurrent = 4,
  maxWaitMs = 30_000,
}: ThrottleOptions = {}): Throttle {
  if (!(minIntervalMs >= 0)) throw new RangeError("minIntervalMs must be >= 0");
  if (!(maxConcurrent >= 1)) throw new RangeError("maxConcurrent must be >= 1");

  const queue: Array<{ start: () => void; fail: () => void; queuedAt: number }> = [];
  let active = 0;
  let nextStartAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function pump(): void {
    while (active < maxConcurrent && queue.length > 0) {
      // Dropped before it takes a start slot, so it doesn't delay the tasks behind it.
      if (Date.now() - queue[0].queuedAt > maxWaitMs) {
        queue.shift()!.fail();
        continue;
      }
      const wait = nextStartAt - Date.now();
      if (wait > 0) {
        if (!timer) {
          timer = setTimeout(() => {
            timer = undefined;
            pump();
          }, wait);
        }
        return;
      }
      nextStartAt = Date.now() + minIntervalMs;
      active++;
      queue.shift()!.start();
    }
  }

  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const start = () => {
          let result: Promise<T>;
          try {
            result = Promise.resolve(task());
          } catch (error) {
            result = Promise.reject(error);
          }
          result.then(resolve, reject).finally(() => {
            active--;
            pump();
          });
        };
        const fail = () => reject(new Error(`Waited over ${maxWaitMs} ms for a turn; not sent`));
        queue.push({ start, fail, queuedAt: Date.now() });
        pump();
      });
    },
  };
}
