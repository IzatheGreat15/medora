import RequirePagePermission from "@/components/auth/RequirePagePermission";
import PatientsPageClient from "./PatientsPageClient";

export default function PatientsPage() {
  return (
    <RequirePagePermission permission="patient.view">
      <PatientsPageClient />
    </RequirePagePermission>
  );
}
