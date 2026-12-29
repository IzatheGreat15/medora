import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

/**
 * Signed clinic-context override for platform admins ([M-08]).
 *
 * The cookie value is `<base64url(payload)>.<base64url(HMAC-SHA256)>`, where
 * the payload binds the target clinic to the platform admin's staff ID and
 * carries a short expiry. A cookie is only honoured when its signature,
 * staff binding and expiry are all valid AND the clinic still exists.
 */
export const ADMIN_CLINIC_CONTEXT_COOKIE = "medora_admin_clinic_ctx";
export const ADMIN_CLINIC_CONTEXT_TTL_SECONDS = 45 * 60;

/**
 * RA 10173 SPI boundary: the override is limited to clinic configuration
 * modules. Patient clinical data (bookings, patients, records) is never
 * reachable through it.
 */
export const ADMIN_OVERRIDE_CONFIG_PATHS = [
  "/branches",
  "/doctors",
  "/services",
  "/settings",
] as const;

export function isAdminOverrideConfigPath(pathname: string): boolean {
  return ADMIN_OVERRIDE_CONFIG_PATHS.some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
}

type ClinicContextPayload = {
  v: 1;
  /** Target clinic ID. */
  c: string;
  /** Platform admin staff ID the cookie is bound to. */
  s: string;
  /** Expiry, seconds since epoch. */
  e: number;
};

function getSigningKey(): Buffer {
  const explicit = process.env.ADMIN_CLINIC_CONTEXT_SECRET;
  if (explicit) {
    return Buffer.from(explicit, "utf8");
  }

  // Fall back to a key derived from the (server-only) service role key so
  // the override works without extra configuration. The derivation label
  // keeps the two keys cryptographically independent.
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    return createHmac("sha256", serviceRoleKey)
      .update("medora:admin-clinic-context:v1")
      .digest();
  }

  throw new Error(
    "ADMIN_CLINIC_CONTEXT_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be set to sign clinic-context cookies.",
  );
}

function sign(encodedPayload: string, key: Buffer): string {
  return createHmac("sha256", key).update(encodedPayload).digest("base64url");
}

export function createClinicContextToken(
  input: { clinicId: string; staffId: string },
  options: { now?: number; key?: Buffer } = {},
): string {
  if (!isUuid(input.clinicId) || !isUuid(input.staffId)) {
    throw new Error("Clinic and staff IDs must be valid UUIDs.");
  }

  const now = options.now ?? Date.now();
  const payload: ClinicContextPayload = {
    v: 1,
    c: input.clinicId,
    s: input.staffId,
    e: Math.floor(now / 1000) + ADMIN_CLINIC_CONTEXT_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );

  return `${encoded}.${sign(encoded, options.key ?? getSigningKey())}`;
}

/**
 * Returns the clinic ID if the token is authentic, unexpired and bound to
 * `staffId`; otherwise null. Never throws on malformed input.
 */
export function verifyClinicContextToken(
  token: string | undefined | null,
  staffId: string,
  options: { now?: number; key?: Buffer } = {},
): string | null {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [encoded, signature] = parts;

  let expected: Buffer;
  let actual: Buffer;
  try {
    expected = Buffer.from(sign(encoded, options.key ?? getSigningKey()), "base64url");
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }

  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!payload || typeof payload !== "object") return null;
  const { v, c, s, e } = payload as Partial<ClinicContextPayload>;

  if (v !== 1 || !isUuid(c) || typeof s !== "string" || typeof e !== "number") {
    return null;
  }

  if (s !== staffId) return null;

  const now = options.now ?? Date.now();
  if (Math.floor(now / 1000) >= e) return null;

  return c;
}

/**
 * Sets the signed override cookie. The caller MUST have already verified
 * that `staffId` belongs to a platform admin (e.g. via requirePlatformAdmin).
 */
export async function setAdminClinicContext(
  staffId: string,
  clinicId: string,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(
    ADMIN_CLINIC_CONTEXT_COOKIE,
    createClinicContextToken({ clinicId, staffId }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: ADMIN_CLINIC_CONTEXT_TTL_SECONDS,
    },
  );
}

export async function clearAdminClinicContext(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_CLINIC_CONTEXT_COOKIE);
}

/**
 * Resolves the active override for a verified platform admin. Returns null
 * when there is no cookie, it fails verification, or the clinic no longer
 * exists. The caller MUST pass the staff ID of an already-verified
 * platform admin; this function does not check the role itself.
 */
export async function getAdminClinicContext(
  platformAdminStaffId: string,
): Promise<{ clinicId: string; clinicName: string } | null> {
  const cookieStore = await cookies();
  const clinicId = verifyClinicContextToken(
    cookieStore.get(ADMIN_CLINIC_CONTEXT_COOKIE)?.value,
    platformAdminStaffId,
  );

  if (!clinicId) return null;

  const { data: clinic, error } = await createSupabaseAdmin()
    .from("clinics")
    .select("id, name")
    .eq("id", clinicId)
    .maybeSingle();

  if (error || !clinic) return null;

  return { clinicId: clinic.id, clinicName: clinic.name };
}
