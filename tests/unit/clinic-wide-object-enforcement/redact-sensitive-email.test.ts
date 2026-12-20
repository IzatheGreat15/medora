// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  REDACTED_VALUE,
  redactSensitiveEmailContent,
} from "@/lib/email/redact-sensitive-email";

describe("redactSensitiveEmailContent", () => {
  it("S9.2.3:T29 [OK] — redacts set-password URLs from queued HTML and text", () => {
    const url = "https://medora.example/set-password?token=secret";
    const result = redactSensitiveEmailContent(
      `<a href="${url}">Set password</a>`,
      `Set password: ${url}`,
      [url],
    );

    expect(result.bodyHtml).not.toContain(url);
    expect(result.bodyText).not.toContain(url);
    expect(result.bodyHtml).toContain(REDACTED_VALUE);
    expect(result.bodyText).toContain(REDACTED_VALUE);
  });
});
