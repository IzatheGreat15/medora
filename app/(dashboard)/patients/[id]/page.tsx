import RequirePagePermission from "@/components/auth/RequirePagePermission";
import PatientDetailPageClient from "./PatientDetailPageClient";

export default function PatientDetailPage() {
  return (
    <RequirePagePermission permission="patient.view">
      <PatientDetailPageClient />
    </RequirePagePermission>
  );
}
