import {
  unwrapActionResult,
  type ActionResult,
} from "@/lib/actions/result";

/**
 * Calls a client-callable Server Action the way the client does: it returns
 * the data on `{ ok: true }` and throws an Error carrying the safe message on
 * `{ ok: false }`. This keeps `rejects.toThrow("<user-facing message>")`
 * assertions meaningful, because only `ActionError` messages (or the action's
 * generic fallback) can appear in that Error.
 *
 * A rejection of the action itself (only Next.js control flow such as
 * `redirect()` should do that) propagates unchanged. Anything that is not an
 * ActionResult fails the test.
 */
export async function callAction<T>(
  promise: Promise<ActionResult<T>>,
): Promise<T> {
  const result = await promise;

  if (
    !result ||
    typeof result !== "object" ||
    typeof (result as { ok?: unknown }).ok !== "boolean"
  ) {
    throw new TypeError(
      "Expected the Server Action to resolve with an ActionResult.",
    );
  }

  return unwrapActionResult(result);
}

/** Successful ActionResult, for mocking Server Actions in component tests. */
export function actionOk<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

/** Failed ActionResult, for mocking Server Actions in component tests. */
export function actionFail(error: string): ActionResult<never> {
  return { ok: false, error };
}

/**
 * Test double for the error thrown by `redirect()` from `next/navigation`.
 * Its digest matches what `unstable_rethrow` recognizes, so `runAction()`
 * re-throws it instead of turning it into a failed ActionResult.
 */
export function nextRedirectError(url: string): Error {
  const error = new Error("NEXT_REDIRECT") as Error & { digest: string };
  error.digest = `NEXT_REDIRECT;replace;${url};307;`;
  return error;
}
