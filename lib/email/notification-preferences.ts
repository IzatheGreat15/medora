import "server-only";

import { createSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Maps an email template code to the `clinic_settings.notification_preferences`
 * key that controls it. Codes that are not listed (staff invites, password
 * emails, ...) are always sent.
 */
export const EMAIL_CODE_TO_PREFERENCE: Readonly<Record<string, string>> = {
  booking_received: "booking_received",
  booking_approved: "booking_confirmed",
  booking_updated: "booking_rescheduled",
  booking_cancelled: "booking_cancelled",
  booking_declined: "booking_cancelled",
};

/**
 * Returns false only when the clinic has explicitly switched the matching
 * preference off. A missing settings row or key keeps the default (enabled),
 * and a read failure fails open so a settings outage never silences
 * patient emails.
 */
export async function isEmailNotificationEnabled(
  clinicId: string,
  templateCode: string,
): Promise<boolean> {
  const preferenceKey = EMAIL_CODE_TO_PREFERENCE[templateCode];

  if (!preferenceKey) {
    return true;
  }

  const { data, error } = await createSupabaseAdmin()
    .from("clinic_settings")
    .select("notification_preferences")
    .eq("clinic_id", clinicId)
    .maybeSingle();

  if (error) {
    console.error(
      "Unable to read notification preferences:",
      error.message,
    );
    return true;
  }

  const preferences = data?.notification_preferences as
    | Record<string, unknown>
    | null
    | undefined;

  return preferences?.[preferenceKey] !== false;
}
