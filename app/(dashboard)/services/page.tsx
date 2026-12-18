import RequirePagePermission from "@/components/auth/RequirePagePermission";
import ServicesPageClient from "./ServicesPageClient";

export default function ServicesPage() {
  return (
    <RequirePagePermission permission="service.view">
      <ServicesPageClient />
    </RequirePagePermission>
  );
}
