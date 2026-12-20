// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderEmailTemplate } from "@/lib/email/render-email-template";
import type { EmailTemplate } from "@/lib/email/types";

const baseTemplate: EmailTemplate = {
  id: "tpl-1",
  clinic_id: null,
  code: "booking_approved",
  name: "Booking Approved",
  subject: "Update for {{ patient_name }} at {{ clinic_name }}",
  body: `<img src="{{ clinic_logo_url }}" /><p>Hi {{ patient_name }}</p><!-- each services --><li>{{ service_name }} ({{ appointment_time }})</li><!-- end each services -->`,
  is_active: true,
};

describe("renderEmailTemplate unit tests", () => {
  it.each([
    {
      caseName: "escapes HTML in variables and renders repeatable service blocks",
      vars: {
        patient_name: 'Ana <script>alert("x")</script>',
        clinic_name: "Harbor & Co",
        clinic_logo_url: "https://medora.test/logo.png",
        services: [
          { service_name: "Consultation", appointment_time: "9:00 AM" },
          { service_name: "X-Ray", appointment_time: "9:30 AM" },
        ],
      },
      expectedSubject:
        "Update for Ana &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; at Harbor &amp; Co",
      expectedHtmlIncludes: [
        'src="https://medora.test/logo.png"',
        "<li>Consultation (9:00 AM)</li><li>X-Ray (9:30 AM)</li>",
      ],
    },
    {
      caseName: "coerces null optional variables and non-array collections to empty strings",
      vars: {
        patient_name: "Ana",
        clinic_name: "Harbor",
        clinic_logo_url: null,
        services: null,
      },
      expectedSubject: "Update for Ana at Harbor",
      expectedHtmlIncludes: ['src=""', "<p>Hi Ana</p>"],
    },
  ])("[OK] $caseName", ({ vars, expectedSubject, expectedHtmlIncludes }) => {
    const rendered = renderEmailTemplate(baseTemplate, vars);

    expect(rendered.subject).toBe(expectedSubject);
    for (const snippet of expectedHtmlIncludes) {
      expect(rendered.bodyHtml).toContain(snippet);
    }
  });

  it.each([
    {
      caseName: "strips javascript: XSS URLs in image src attributes",
      url: "javascript:alert(1)",
    },
    {
      caseName: "strips data: URI payloads in image src attributes",
      url: "data:text/html,<script>alert(1)</script>",
    },
    {
      caseName: "strips malformed non-URL strings in image src attributes",
      url: "not a valid url",
    },
  ])("[NG] $caseName", ({ url }) => {
    const rendered = renderEmailTemplate(baseTemplate, {
      patient_name: "Ana",
      clinic_name: "Harbor",
      clinic_logo_url: url,
      services: [],
    });

    expect(rendered.bodyHtml).toContain('src=""');
    expect(rendered.bodyHtml).not.toContain("javascript:");
  });

  it("[NG] throws listing all unresolved template placeholders", () => {
    expect(() =>
      renderEmailTemplate(baseTemplate, { patient_name: "Ana" }),
    ).toThrow("Unresolved email variables: clinic_name, clinic_logo_url");
  });

  it("[OK] renders seeded booking_received migration template without unresolved variables", () => {
    const migrationSql = readFileSync(
      resolve(
        process.cwd(),
        "supabase/migrations/20261216190500_seed_booking_received_email_template.sql",
      ),
      "utf8",
    );

    expect(migrationSql).toContain("'booking_received'");
    expect(migrationSql).toContain("'Booking Request Received'");

    const subjectMatch = migrationSql.match(
      /'Booking Request Received',\s*'[^']*',\s*'([^']+)'/,
    );
    const bodyMatch = migrationSql.match(/\$email\$([\s\S]*?)\$email\$/);

    expect(subjectMatch?.[1]).toBeTruthy();
    expect(bodyMatch?.[1]).toBeTruthy();

    const template: EmailTemplate = {
      id: "tpl-booking-received",
      clinic_id: null,
      code: "booking_received",
      name: "Booking Request Received",
      subject: subjectMatch![1],
      body: bodyMatch![1],
      is_active: true,
    };

    const rendered = renderEmailTemplate(template, {
      clinic_name: "Harbor Clinic",
      clinic_logo_url: "https://medora.test/logo.png",
      clinic_header_image_url: "https://medora.test/header.png",
      clinic_contact_url: "https://medora.test/contact",
      patient_name: "Alex Patient",
      appointment_date: "February 3, 2026",
      branch_name: "Central Branch",
      branch_address: "10 Main Street",
      services: [
        {
          service_name: "Consultation",
          doctor_name: "Dr Mira Santos",
          duration: "30 minutes",
          appointment_time: "9:00 AM",
          price: "₱850.00",
        },
      ],
    });

    expect(rendered.subject).toContain("Booking Request Received");
    expect(rendered.subject).toContain("Harbor Clinic");
    expect(rendered.bodyHtml).toContain("PENDING APPROVAL");
    expect(rendered.bodyHtml).toContain("Alex Patient");
    expect(rendered.bodyHtml).toContain("Central Branch");
    expect(rendered.bodyHtml).toContain("Consultation");
    expect(rendered.bodyHtml).toContain("Dr Mira Santos");
    expect(rendered.bodyHtml).toContain("9:00 AM");
  });
});

