import { expect, test } from "@playwright/test";

test.describe("Google OAuth API routes", () => {
  test("[NG] NG-Auth: unauthenticated GET /api/auth/google returns 401 JSON without redirecting to Google", async ({
    request,
  }) => {
    const response = await request.get("/api/auth/google", {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(401);
    const location = response.headers()["location"] ?? "";
    expect(location).not.toContain("accounts.google.com");

    const body = await response.json();
    expect(body).toEqual({ error: "Unauthorized" });
    expect(JSON.stringify(body)).not.toContain("refresh_token");
  });

  test("[NG] NG-Auth: unauthenticated GET /api/auth/google/callback returns 401 JSON without leaking tokens", async ({
    request,
  }) => {
    const response = await request.get("/api/auth/google/callback?code=fake-code", {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(401);
    const location = response.headers()["location"] ?? "";
    expect(location).not.toContain("accounts.google.com");

    const body = await response.json();
    expect(body).toEqual({ error: "Unauthorized" });
    expect(JSON.stringify(body)).not.toContain("refresh_token");
  });
});
