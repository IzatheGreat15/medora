import RequirePagePermission from "@/components/auth/RequirePagePermission";
import BranchesPageClient from "./BranchesPageClient";

export default function BranchesPage() {
  return (
    <RequirePagePermission permission="branch.view">
      <BranchesPageClient />
    </RequirePagePermission>
  );
}
