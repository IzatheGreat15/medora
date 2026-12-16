// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/email", () => ({
  processEmailQueue: vi.fn(),
}));

import { processEmailQueue } from "@/lib/email";
import { GET } from "@/app/api/cron/process-emails/route";

describe("GET /api/cron/process-emails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("[NG] returns 401 when CRON_SECRET is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const request = new NextRequest("http://localhost/api/cron/process-emails");

    const response = await GET(request);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
    expect(processEmailQueue).not.toHaveBeenCalled();
  });

  it("[NG] returns 401 when authorization header does not match CRON_SECRET", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret");
    const request = new NextRequest("http://localhost/api/cron/process-emails", {
      headers: { authorization: "Bearer wrong-secret" },
    });

    const response = await GET(request);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
    expect(processEmailQueue).not.toHaveBeenCalled();
  });

  it("[OK] processes email queue when bearer token matches CRON_SECRET", async () => {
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
});

