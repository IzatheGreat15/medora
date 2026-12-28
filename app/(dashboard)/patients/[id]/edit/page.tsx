import RequirePagePermission from "@/components/auth/RequirePagePermission";
import EditPatientPageClient from "./EditPatientPageClient";

export default function EditPatientPage() {
  return (
    <RequirePagePermission permission="patient.update">
      <EditPatientPageClient />
    </RequirePagePermission>
  );
}
