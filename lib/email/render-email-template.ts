
import "server-only";

import type {
  EmailTemplate,
  EmailVariables,
  RenderedEmail,
} from "./types";
import { createSupabaseAdmin } from "../supabase/admin";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}

function replaceVariables(
  content: string,
  variables: EmailVariables
): string {
  return content.replace(
    /{{\s*([a-zA-Z0-9_]+)\s*}}/g,
    (match, key: string) => {
      if (!(key in variables)) {
        return match;
      }

      const value = variables[key];

      return value === null || value === undefined
        ? ""
        : escapeHtml(String(value));
    }
  );
}

function validateImageUrl(value: string): string {
  try {
    const url = new URL(value);

    if (!["https:", "http:"].includes(url.protocol)) {
      return "";
    }

    return escapeAttribute(url.toString());
  } catch {
    return "";
  }
}


export function renderEmailTemplate(
  template: EmailTemplate,
  variables: EmailVariables = {}
): RenderedEmail {
  // Replace individual HTML variables.
  const replaceHtmlVariables = (
    content: string,
    values: EmailVariables
  ): string => {
    return content.replace(
      /{{\s*([a-zA-Z0-9_]+)\s*}}/g,
      (match, key: string) => {
        if (!(key in values)) {
          return match;
        }

        const value = values[key];

        if (value === null || value === undefined) {
          return "";
        }

        // Validate URLs used in image src attributes.
        const isImageSource = new RegExp(
          `src\\s*=\\s*["']{{\\s*${key}\\s*}}["']`,
          "i"
        ).test(content);

        if (isImageSource) {
          return validateImageUrl(String(value));
        }

        return escapeHtml(String(value));
      }
    );
  };

  // Process repeatable sections.
  // Example:
  // <!-- each services -->
  //   {{service_name}}
  // <!-- end each services -->
  const renderRepeatableSections = (
    content: string,
    values: EmailVariables
  ): string => {
    return content.replace(
      /<!--\s*each\s+([a-zA-Z0-9_]+)\s*-->([\s\S]*?)<!--\s*end\s+each\s+\1\s*-->/gi,
      (
        match,
        collectionName: string,
        sectionHtml: string
      ) => {
        const collection = values[collectionName];

        if (!Array.isArray(collection)) {
          return "";
        }

        return collection
          .map((item) => {
            if (
              typeof item !== "object" ||
              item === null ||
              Array.isArray(item)
            ) {
              return "";
            }

            return replaceHtmlVariables(
              sectionHtml,
              item as EmailVariables
            );
          })
          .join("");
      }
    );
  };

  // Render subject variables.
  const subject = replaceVariables(template.subject, variables);

  // Render repeatable sections first.
  const bodyWithRepeatableSections = renderRepeatableSections(
    template.body,
    variables
  );

  // Then render the remaining booking-level variables.
  const bodyHtml = replaceHtmlVariables(
    bodyWithRepeatableSections,
    variables
  );

  // Check for unresolved variables.
  const unresolvedVariables = [
    ...new Set(
      [
        ...subject.matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g),
      ]
        .map((match) => match[1])
        .concat(
          [
            ...bodyHtml.matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g),
          ].map((match) => match[1])
        )
    ),
  ];

  if (unresolvedVariables.length > 0) {
    throw new Error(
      `Unresolved email variables: ${unresolvedVariables.join(", ")}`
    );
  }

  // Convert HTML to plain text.
  const bodyText = bodyHtml
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();

  return {
    subject,
    bodyHtml,
    bodyText,
  };
}

export async function getEmailTemplate(
  code: string,
  clinicId: string | null,
): Promise<EmailTemplate | null> {
  const supabase = createSupabaseAdmin();

  // If a clinic ID is provided, look for its custom template first.
  if (clinicId) {
    const { data: clinicTemplate, error: clinicError } = await supabase
      .from("email_templates")
      .select("*")
      .eq("code", code)
      .eq("clinic_id", clinicId)
      .eq("is_active", true)
      .maybeSingle();

    if (clinicError) {
      console.error("Error fetching clinic email template:", clinicError);
      return null;
    }

    if (clinicTemplate) {
      return clinicTemplate as EmailTemplate;
    }
  }

  // Fall back to the global template.
  const { data: globalTemplate, error: globalError } = await supabase
    .from("email_templates")
    .select("*")
    .eq("code", code)
    .is("clinic_id", null)
    .eq("is_active", true)
    .maybeSingle();

  if (globalError) {
    console.error("Error fetching global email template:", globalError);
    return null;
  }

  return globalTemplate as EmailTemplate | null;
}
