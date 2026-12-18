import RequirePagePermission from "@/components/auth/RequirePagePermission";
import DoctorsPageClient from "./DoctorsPageClient";

export default function DoctorsPage() {
  return (
    <RequirePagePermission permission="doctor.view">
      <DoctorsPageClient />
    </RequirePagePermission>
  );
}
