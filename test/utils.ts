import { assertThrows } from "@std/assert";
import { test } from "@cross/test";

// Convenience function for asynchronous testing
export function timeout(timeoutMs: number, fn: Function) {
  return () => {
    //@ts-ignore Cross Runtime
    let to: number | NodeJS.Timeout | undefined;
    return new Promise((resolve, reject) => {
      fn(resolve, reject);
      to = setTimeout(() => {
        reject(new Error("Timeout"));
      }, timeoutMs);
    }).finally(() => {
      clearTimeout(to as number);
    });
  };
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Table-driven variants of common one-line tests. Each row is still its own test, with its own
// name. The error class and messages apply to every row in the call, as in assertThrows.
// deno-lint-ignore no-explicit-any
type ErrorClass = new (...args: any[]) => Error;
type Case = [name: string, fn: () => unknown];

export function shouldThrow(
  cases: Case[],
  errorClass?: ErrorClass,
  msgIncludes?: string,
  msg?: string,
): void {
  for (const [name, fn] of cases) {
    test(name, () => {
      if (errorClass) assertThrows(fn, errorClass, msgIncludes, msg);
      else assertThrows(fn, msg);
    });
  }
}

export function shouldNotThrow(cases: Case[]): void {
  for (const [name, fn] of cases) test(name, () => void fn());
}

// One named test per row. The values after the name are passed to fn.
export function testEach<T extends unknown[]>(
  cases: [name: string, ...args: T][],
  fn: (...args: T) => void,
): void {
  for (const [name, ...args] of cases) test(name, () => fn(...(args as unknown as T)));
}
