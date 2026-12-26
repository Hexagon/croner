/**
 * Helper function to check if a variable is a function.
 *
 * @param v The variable to check.
 * @returns True if the variable is a function, false otherwise.
 * @private
 */
function isFunction(v: unknown): v is (...args: unknown[]) => unknown {
  return typeof v === "function";
}

/**
 * Helper function to unref a timer in both Deno and Node.js.
 *
 * @param timer The timer to unref.
 * @private
 */
//@ts-ignore Cross Runtime
function unrefTimer(timer: NodeJS.Timeout | number) {
  //@ts-ignore Cross Runtime
  if (typeof Deno !== "undefined" && typeof Deno.unrefTimer !== "undefined") {
    //@ts-ignore Cross Runtime
    Deno.unrefTimer(timer as number);
    //@ts-ignore Cross Runtime
  } else if (timer && typeof (timer as NodeJS.Timeout).unref !== "undefined") {
    //@ts-ignore Cross Runtime
    (timer as NodeJS.Timeout).unref();
  }
}

/**
 * Helper function to ref a timer again in both Deno and Node.js, after unrefTimer.
 *
 * @param timer The timer to ref.
 * @private
 */
//@ts-ignore Cross Runtime
function refTimer(timer: NodeJS.Timeout | number) {
  //@ts-ignore Cross Runtime
  if (typeof Deno !== "undefined" && typeof Deno.refTimer !== "undefined") {
    //@ts-ignore Cross Runtime
    Deno.refTimer(timer as number);
    //@ts-ignore Cross Runtime
  } else if (timer && typeof (timer as NodeJS.Timeout).ref !== "undefined") {
    //@ts-ignore Cross Runtime
    (timer as NodeJS.Timeout).ref();
  }
}

export { isFunction, refTimer, unrefTimer };
