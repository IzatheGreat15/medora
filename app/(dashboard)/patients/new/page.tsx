import RequirePagePermission from "@/components/auth/RequirePagePermission";
import NewPatientPageClient from "./NewPatientPageClient";

export default function NewPatientPage() {
  return (
    <RequirePagePermission permission="patient.create">
      <NewPatientPageClient />
    </RequirePagePermission>
  );
}
