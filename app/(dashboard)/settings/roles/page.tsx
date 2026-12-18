import RequirePagePermission from "@/components/auth/RequirePagePermission";
import RolesSection from "@/components/settings/RolesSection";

export const metadata = {
  title: "Roles & Permissions",
  description: "Manage custom clinic roles and permissions.",
};

export default function RolesPage() {
  return (
    <RequirePagePermission permission="role.view">
      <RolesSection />
    </RequirePagePermission>
  );
}
