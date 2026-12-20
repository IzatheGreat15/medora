// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/email", () => ({
  processEmailQueue: vi.fn(),
}));

import { processEmailQueue } from "@/lib/email";
import { GET } from "@/app/api/cron/process-emails/route";

describe("GET /api/cron/process-emails", () => {
  // Note: Unauthenticated GET access (with CRON_SECRET disabled) is an intentional
  // temporary workaround matching app/api/cron/process-emails/route.ts and must be
  // re-enabled before production hardening.
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("[OK] processes email queue without requiring CRON_SECRET or authorization header", async () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.mocked(processEmailQueue).mockResolvedValue({
      processed: 1,
      sent: 1,
      failed: 0,
      skipped: 0,
    });

    const request = new NextRequest("http://localhost/api/cron/process-emails");
    const response = await GET(request);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      processed: 1,
      sent: 1,
      failed: 0,
      skipped: 0,
    });
    expect(processEmailQueue).toHaveBeenCalledOnce();
  });

  it("[OK] processes email queue when bearer token is provided", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret");
    vi.mocked(processEmailQueue).mockResolvedValue({
      processed: 2,
      sent: 2,
      failed: 0,
      skipped: 0,
    });

    const request = new NextRequest("http://localhost/api/cron/process-emails", {
      headers: { authorization: "Bearer super-secret" },
    });

    const response = await GET(request);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      processed: 2,
      sent: 2,
      failed: 0,
      skipped: 0,
    });
    expect(processEmailQueue).toHaveBeenCalledOnce();
  });

  it("[NG] returns 500 with error message when processEmailQueue throws", async () => {
    vi.mocked(processEmailQueue).mockRejectedValue(
      new Error("Queue unavailable"),
    );

    const request = new NextRequest("http://localhost/api/cron/process-emails");
    const response = await GET(request);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "Queue unavailable",
    });
    expect(processEmailQueue).toHaveBeenCalledOnce();
  });
});
