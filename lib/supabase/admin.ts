import "server-only";

import { createClient } from "@supabase/supabase-js";

import { isUuid } from "@/lib/uuid";

/**
 * Who is behind the writes made with this client, for `public.audit_logs`.
 *
 * - `{ actorId }`: a signed-in staff member (platform_admin or clinic_user).
 * - `{ actorKind: "public" }`: an unauthenticated visitor (online booking,
 *   patient responses).
 * - omitted: a system process (cron, email queue, auth bootstrap).
 *
 * The audit trigger trusts these headers only on service-role requests,
 * and only this server holds the service-role key.
 */
export type AuditActor = { actorId: string } | { actorKind: "public" };

export const AUDIT_ACTOR_ID_HEADER = "x-medora-actor-id";
export const AUDIT_ACTOR_KIND_HEADER = "x-medora-actor-kind";

export function auditActorHeaders(actor?: AuditActor): Record<string, string> {
  if (!actor) return {};

  if ("actorId" in actor) {
    if (!isUuid(actor.actorId)) {
      throw new Error("Audit actor ID must be a valid UUID.");
    }
    return { [AUDIT_ACTOR_ID_HEADER]: actor.actorId };
  }

  return { [AUDIT_ACTOR_KIND_HEADER]: "public" };
}

export function createSupabaseAdmin(actor?: AuditActor) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !secretKey) {
    throw new Error("Missing Supabase server environment variables.");
  }

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: auditActorHeaders(actor),
    },
  });
}
