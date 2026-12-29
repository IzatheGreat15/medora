import { afterEach, describe, expect, it, vi } from "vitest";
import { notFound, redirect } from "next/navigation";

import {
  ActionError,
  DEFAULT_ACTION_ERROR_MESSAGE,
  unwrapActionResult,
} from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";

describe("Server Action result convention", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("[OK] runAction resolves the body's value as { ok: true, data }", async () => {
    await expect(runAction(async () => ({ id: "b-1" }))).resolves.toEqual({
      ok: true,
      data: { id: "b-1" },
    });
  });

  it("[NG] runAction resolves an ActionError as { ok: false } with its message instead of rejecting", async () => {
    await expect(
      runAction(async () => {
        throw new ActionError("Branch not found.");
      }),
    ).resolves.toEqual({ ok: false, error: "Branch not found." });
  });

  it("[NG] runAction hides unexpected error messages behind the fallback and logs them on the server", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const internal = new Error('relation "branches" does not exist');

    await expect(
      runAction(async () => {
        throw internal;
      }, "Unable to load branches."),
    ).resolves.toEqual({ ok: false, error: "Unable to load branches." });
    await expect(
      runAction(async () => {
        throw internal;
      }),
    ).resolves.toEqual({ ok: false, error: DEFAULT_ACTION_ERROR_MESSAGE });
    expect(consoleError).toHaveBeenCalledWith(
      "Unexpected Server Action error:",
      internal,
    );
  });

  it("[NG] runAction re-throws Next.js redirect() and notFound() control flow untouched", async () => {
    await expect(
      runAction(async () => redirect("/login")),
    ).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;/) });
    await expect(
      runAction(async () => notFound()),
    ).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/) });
  });

  it("[OK] unwrapActionResult returns data for ok results", () => {
    expect(unwrapActionResult({ ok: true, data: [1, 2] })).toEqual([1, 2]);
  });

  it("[NG] unwrapActionResult throws a client-side Error carrying the safe message for failed results", () => {
    expect(() =>
      unwrapActionResult({ ok: false, error: "This time is no longer available." }),
    ).toThrow(new Error("This time is no longer available."));
  });
});
