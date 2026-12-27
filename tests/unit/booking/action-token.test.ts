import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  createBookingActionToken,
  verifyBookingActionToken,
} from "@/lib/booking/action-token";

const key = Buffer.from("unit-test-key");
const bookingId = "123e4567-e89b-12d3-a456-426614174000";
const clinicId = "11111111-1111-4111-8111-111111111111";
const now = Date.UTC(2030, 0, 1);

describe("booking action token", () => {
  it("[OK] verifies a fresh token for the booking it was issued for", () => {
    const token = createBookingActionToken({ bookingId, clinicId }, { now, key });

    expect(verifyBookingActionToken(token, bookingId, { now, key })).toEqual({
      valid: true,
      bookingId,
      clinicId,
    });
  });

  it("[NG] rejects an expired token", () => {
    const token = createBookingActionToken(
      { bookingId, clinicId },
      { now, key, ttlSeconds: 60 },
    );

    expect(
      verifyBookingActionToken(token, bookingId, { now: now + 61_000, key }),
    ).toEqual({ valid: false, reason: "expired" });
  });

  it("[NG] rejects a token issued for another booking", () => {
    const token = createBookingActionToken({ bookingId, clinicId }, { now, key });

    expect(
      verifyBookingActionToken(token, "123e4567-e89b-12d3-a456-426614174999", {
        now,
        key,
      }),
    ).toEqual({ valid: false, reason: "booking" });
  });

  it("[NG] rejects a token with a modified payload", () => {
    const token = createBookingActionToken({ bookingId, clinicId }, { now, key });
    const [, signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({ b: bookingId, c: "other-clinic", e: now / 1000 + 999999 }),
    ).toString("base64url");

    expect(
      verifyBookingActionToken(`${forged}.${signature}`, bookingId, { now, key }),
    ).toEqual({ valid: false, reason: "signature" });
  });

  it("[NG] rejects a token signed with a different key", () => {
    const token = createBookingActionToken(
      { bookingId, clinicId },
      { now, key: Buffer.from("another-key") },
    );

    expect(verifyBookingActionToken(token, bookingId, { now, key })).toEqual({
      valid: false,
      reason: "signature",
    });
  });

  it.each([undefined, null, 42, "", "no-dot", "a.b.c", "x".repeat(2000)])(
    "[NG] rejects malformed input %#",
    (input) => {
      expect(verifyBookingActionToken(input, bookingId, { now, key }).valid).toBe(
        false,
      );
    },
  );

  it("[NG] rejects a correctly signed token whose payload is not valid JSON", () => {
    const encoded = Buffer.from("not json").toString("base64url");
    const signature = createHmac("sha256", key).update(encoded).digest("base64url");

    expect(
      verifyBookingActionToken(`${encoded}.${signature}`, bookingId, { now, key }),
    ).toEqual({ valid: false, reason: "malformed" });
  });
});
