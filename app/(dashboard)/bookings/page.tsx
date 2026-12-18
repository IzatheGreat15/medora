import RequirePagePermission from "@/components/auth/RequirePagePermission";
import BookingsPageClient from "./BookingsPageClient";

export default function BookingsPage() {
  return (
    <RequirePagePermission permission="booking.view">
      <BookingsPageClient />
    </RequirePagePermission>
  );
}
