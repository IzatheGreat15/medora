import "server-only";
import { unstable_rethrow } from "next/navigation";
import {
  ActionError,
  DEFAULT_ACTION_ERROR_MESSAGE,
  type ActionResult,
} from "./result";

/**
 * Runs a Server Action body and converts its outcome into an ActionResult.
 * Use it as the whole body of an exported, client-callable action:
 *
 *   export async function getThing(id: string) {
 *     return runAction(async () => { ... }, "Unable to load the thing.");
 *   }
 *
 * - `ActionError` messages are returned verbatim.
 * - Next.js control-flow errors (`redirect()`, `notFound()`, dynamic-API
 *   bailouts) are re-thrown untouched.
 * - Anything else is logged and replaced by `fallbackMessage`.
 */
export async function runAction<T>(
  body: () => Promise<T>,
  fallbackMessage: string = DEFAULT_ACTION_ERROR_MESSAGE,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await body() };
  } catch (error) {
    unstable_rethrow(error);

    if (error instanceof ActionError) {
      return { ok: false, error: error.message };
    }

    console.error("Unexpected Server Action error:", error);
    return { ok: false, error: fallbackMessage };
  }
}
