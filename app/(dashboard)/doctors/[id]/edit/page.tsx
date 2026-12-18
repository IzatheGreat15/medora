import RequirePagePermission from "@/components/auth/RequirePagePermission";
import EditDoctorPageClient from "./EditDoctorPageClient";

export default function EditDoctorPage() {
  return (
    <RequirePagePermission permission="doctor.update">
      <EditDoctorPageClient />
    </RequirePagePermission>
  );
}
