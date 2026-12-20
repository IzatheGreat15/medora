import RequirePagePermission from "@/components/auth/RequirePagePermission";
import EmailTemplatePageClient from "./EmailTemplatePageClient";

export default function EmailTemplatePage() {
  return (
    <RequirePagePermission permission="email_template.update">
      <EmailTemplatePageClient />
    </RequirePagePermission>
  );
}
