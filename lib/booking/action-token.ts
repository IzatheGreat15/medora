import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Time-bounded, HMAC-SHA256 signed token that authorises one patient action
 * (currently: cancelling an updated booking) on exactly one booking of one
 * clinic. It is emailed to the patient inside `decline_url`, so possession of
 * the token is the patient's proof of identity.
 */

const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60;

type TokenPayload = {
  /** Booking ID. */
  b: string;
  /** Clinic ID the booking belonged to when the token was issued. */
  c: string;
  /** Expiry, seconds since epoch. */
  e: number;
};

export type BookingActionTokenResult =
  | { valid: true; bookingId: string; clinicId: string }
  | { valid: false; reason: "malformed" | "signature" | "expired" | "booking" };

function getSigningKey(): Buffer {
  const explicit = process.env.BOOKING_ACTION_TOKEN_SECRET;
  if (explicit) {
    return Buffer.from(explicit, "utf8");
  }

  // Derive an independent key from the server-only service role key so no
  // extra configuration is required. The label keeps the keys independent.
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    return createHmac("sha256", serviceRoleKey)
      .update("medora:booking-action-token:v1")
      .digest();
  }

  throw new Error(
    "BOOKING_ACTION_TOKEN_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be set to sign booking action tokens.",
  );
}

function sign(encodedPayload: string, key: Buffer): string {
  return createHmac("sha256", key).update(encodedPayload).digest("base64url");
}

export function createBookingActionToken(
  input: { bookingId: string; clinicId: string },
  options: { now?: number; ttlSeconds?: number; key?: Buffer } = {},
): string {
  const now = options.now ?? Date.now();
  const payload: TokenPayload = {
    b: input.bookingId,
    c: input.clinicId,
    e: Math.floor(now / 1000) + (options.ttlSeconds ?? DEFAULT_TTL_SECONDS),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );

  return `${encoded}.${sign(encoded, options.key ?? getSigningKey())}`;
}

/**
 * Verifies signature, expiry and that the token was issued for `bookingId`.
 * The caller must still compare the returned `clinicId` with the booking's
 * current `clinic_id`.
 */
export function verifyBookingActionToken(
  token: unknown,
  bookingId: string,
  options: { now?: number; key?: Buffer } = {},
): BookingActionTokenResult {
  if (typeof token !== "string" || token.length > 1024) {
    return { valid: false, reason: "malformed" };
  }

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "malformed" };
  }

  const [encoded, signature] = parts;
  const expected = Buffer.from(
    sign(encoded, options.key ?? getSigningKey()),
    "utf8",
  );
  const actual = Buffer.from(signature, "utf8");

  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { valid: false, reason: "signature" };
  }

  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "malformed" };
  }

  if (
    typeof payload?.b !== "string" ||
    typeof payload?.c !== "string" ||
    typeof payload?.e !== "number"
  ) {
    return { valid: false, reason: "malformed" };
  }

  if (payload.e * 1000 < (options.now ?? Date.now())) {
    return { valid: false, reason: "expired" };
  }

  if (payload.b !== bookingId) {
    return { valid: false, reason: "booking" };
  }

  return { valid: true, bookingId: payload.b, clinicId: payload.c };
}
