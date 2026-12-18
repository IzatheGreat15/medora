import RequirePagePermission from "@/components/auth/RequirePagePermission";
import StaffSection from "@/components/settings/StaffSection";

export const metadata = {
  title: "Staff Management",
  description: "Manage your clinic staff members.",
};

export default function StaffPage() {
  return (
    <RequirePagePermission permission="staff.view">
      <StaffSection />
    </RequirePagePermission>
  );
}
