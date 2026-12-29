/**
 * Server Action result convention (client-safe half).
 *
 * Production React replaces the message of any error thrown out of a Server
 * Action with a generic digest ("Minified React error #441"), so a thrown
 * "Branch not found." never reaches the user. Client-callable Server Actions
 * therefore return an `ActionResult<T>` instead of throwing:
 *
 * - Inside an action, throw `ActionError` for expected, user-facing failures;
 *   `runAction()` (lib/actions/run-action.ts) returns its message verbatim as
 *   `{ ok: false, error }`.
 * - Any other thrown error (raw Supabase/DB messages, bugs) is logged on the
 *   server and replaced by the action's generic fallback message, so internal
 *   details never reach the browser.
 * - Client code calls `unwrapActionResult(await action(...))`, which returns
 *   the data or throws a client-side `Error` carrying the safe message.
 *
 * Form actions driven by `useActionState` already return a state object and
 * keep their own shape.
 */

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const DEFAULT_ACTION_ERROR_MESSAGE =
  "Something went wrong. Please try again.";

/** An expected failure whose message is safe to show to the user. */
export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}

/** Client helper: returns the data, or throws an Error with the safe message. */
export function unwrapActionResult<T>(result: ActionResult<T>): T {
  if (result.ok) {
    return result.data;
  }

  throw new Error(result.error);
}
