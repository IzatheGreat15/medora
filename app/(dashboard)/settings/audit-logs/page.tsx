import RequirePagePermission from "@/components/auth/RequirePagePermission";
import AuditLogsSection from "@/components/settings/audit-logs/AuditLogsSection";

export const metadata = {
  title: "Audit Logs",
  description: "Read-only history of changes in your clinic.",
};

export default function AuditLogsPage() {
  return (
    <RequirePagePermission permission="audit_log.view">
      <AuditLogsSection />
    </RequirePagePermission>
  );
}
