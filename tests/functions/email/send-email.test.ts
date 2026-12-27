// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/email/resolve-email-variables", () => ({
  resolveEmailVariables: vi.fn().mockResolvedValue({ patient_name: "Alex" }),
}));
vi.mock("@/lib/email/process-email-queue", () => ({
  processEmailQueue: vi.fn(),
}));

import { sendEmail } from "@/lib/email/send-email";
import { processEmailQueue } from "@/lib/email/process-email-queue";
import { installInMemorySupabase } from "../../helpers/supabase-double";

const CLINIC_ID = "11111111-1111-4111-8111-111111111111";
const TEMPLATE_ID = "22222222-2222-4222-8222-222222222222";

function setup() {
  return installInMemorySupabase({
    email_templates: [
      {
        id: TEMPLATE_ID,
        clinic_id: null,
        code: "booking_received",
        name: "Booking received",
        subject: "Hello {{patient_name}}",
        body: "<p>Hi {{patient_name}}</p>",
        is_active: true,
      },
    ],
    emails: [],
  });
}

function send() {
  return sendEmail({
    templateId: TEMPLATE_ID,
    clinicId: CLINIC_ID,
    to: "alex@example.invalid",
    recipientName: "Alex",
  });
}

function setQueuedRowStatus(
  db: ReturnType<typeof setup>,
  status: string,
) {
  vi.mocked(processEmailQueue).mockImplementation(async () => {
    for (const row of db.tables.emails) row.status = status;
    return { processed: 1, sent: 0, failed: 0, skipped: 0 };
  });
}

describe("sendEmail status reporting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("[OK] reports sent when the queued row was delivered", async () => {
    const db = setup();
    setQueuedRowStatus(db, "sent");

    const result = await send();

    expect(result).toMatchObject({ success: true, status: "sent" });
    expect(db.tables.emails).toHaveLength(1);
  });

  it("[NG] does not report sent when delivery failed permanently", async () => {
    const db = setup();
    setQueuedRowStatus(db, "failed");

    const result = await send();

    expect(result).toMatchObject({ success: true, status: "failed" });
  });

  it("[NG] does not report sent when the row is requeued after a transport error", async () => {
    const db = setup();
    setQueuedRowStatus(db, "queued");

    const result = await send();

    expect(result.status).toBe("queued");
  });

  it("[NG] does not report sent when queue processing throws", async () => {
    setup();
    vi.mocked(processEmailQueue).mockRejectedValue(new Error("db down"));

    const result = await send();

    expect(result).toMatchObject({ success: true, status: "queued" });
  });

  it("[NG] rejects an invalid recipient without queueing an email", async () => {
    const db = setup();

    const result = await sendEmail({
      templateId: TEMPLATE_ID,
      clinicId: CLINIC_ID,
      to: "not-an-email",
    });

    expect(result.success).toBe(false);
    expect(db.tables.emails).toHaveLength(0);
    expect(processEmailQueue).not.toHaveBeenCalled();
  });
});
