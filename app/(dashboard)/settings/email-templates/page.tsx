
import RequirePagePermission from "@/components/auth/RequirePagePermission";
import EmailTemplatesSection from "@/components/settings/email-templates/EmailTemplatesSection";

export const metadata = {
  title: "Email Templates",
  description: "Manage your email templates.",
};

export default function EmailTemplatesPage() {
  return (
    <RequirePagePermission permission="email_template.view">
      <EmailTemplatesSection />
    </RequirePagePermission>
  );
}
