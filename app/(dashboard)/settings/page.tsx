import RequirePagePermission from "@/components/auth/RequirePagePermission";
import SettingsPageClient from "./SettingsPageClient";

export default function SettingsPage() {
  return (
    <RequirePagePermission permission="clinic_settings.view">
      <SettingsPageClient />
    </RequirePagePermission>
  );
}
