export const REDACTED_VALUE = "[REDACTED]";

export function redactSensitiveEmailContent(
  html: string,
  text: string | null,
  sensitiveValues: readonly string[] = [],
): { bodyHtml: string; bodyText: string | null } {
  let bodyHtml = html;
  let bodyText = text;

  for (const value of sensitiveValues) {
    const trimmed = value.trim();
    if (!trimmed) continue;

    bodyHtml = bodyHtml.split(trimmed).join(REDACTED_VALUE);
    if (bodyText) {
      bodyText = bodyText.split(trimmed).join(REDACTED_VALUE);
    }
  }

  return { bodyHtml, bodyText };
}
