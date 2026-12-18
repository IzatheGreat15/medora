import RequirePagePermission from "@/components/auth/RequirePagePermission";
import EditBranchPageClient from "./EditBranchPageClient";

export default function EditBranchPage() {
  return (
    <RequirePagePermission permission="branch.update">
      <EditBranchPageClient />
    </RequirePagePermission>
  );
}
