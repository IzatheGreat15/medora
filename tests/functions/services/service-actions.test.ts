// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import {
  createService,
  deleteService,
  getServices,
  setServiceStatus,
  updateService,
} from "@/app/(dashboard)/services/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const CLINIC_B = "22222222-2222-2222-2222-222222222222";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const SVC_A = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const SVC_B = "cccccccc-cccc-cccc-cccc-cccccccccccc";

describe("services CRUD server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: STAFF_A } as never,
      staff: {
        id: STAFF_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Ana",
        last_name: "Reyes",
        role: "clinic_user",
        clinic_role: "owner",
      },
    });
  });

  it("[OK] createService trims name, persists active service, and revalidates /services", async () => {
    const db = installInMemorySupabase({ services: [] });

    const created = await createService({
      name: "  Consultation  ",
      duration: 30,
      rate: 850,
    });

    expect(created).toMatchObject({
      clinic_id: CLINIC_A,
      name: "Consultation",
      duration: 30,
      rate: 850,
      status: "Active",
      created_by: STAFF_A,
      updated_by: STAFF_A,
    });
    expect(db.tables.services).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it("[OK] getServices returns only services belonging to the current clinic", async () => {
    installInMemorySupabase({
      services: [
        {
          id: SVC_A,
          clinic_id: CLINIC_A,
          name: "Clinic A Consult",
          duration: 30,
          rate: 800,
          status: "Active",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
        {
          id: SVC_B,
          clinic_id: CLINIC_B,
          name: "Clinic B Consult",
          duration: 45,
          rate: 1200,
          status: "Active",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          created_by: "staff-b",
          updated_by: "staff-b",
        },
      ],
    });

    const list = await getServices();

    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(SVC_A);
  });

  it("[OK] updateService updates fields within clinic scope and revalidates /services", async () => {
    const db = installInMemorySupabase({
      services: [
        {
          id: SVC_A,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
      ],
    });

    const updated = await updateService(SVC_A, {
      name: "Extended Consult",
      duration: 45,
      rate: 1100,
    });

    expect(updated).toMatchObject({
      id: SVC_A,
      name: "Extended Consult",
      duration: 45,
      rate: 1100,
    });
    expect(db.tables.services[0].name).toBe("Extended Consult");
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it("[OK] setServiceStatus updates active/inactive status within clinic scope", async () => {
    const db = installInMemorySupabase({
      services: [
        {
          id: SVC_A,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
        },
      ],
    });

    await setServiceStatus(SVC_A, "Inactive");

    expect(db.tables.services[0].status).toBe("Inactive");
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it("[OK] deleteService removes the clinic's service and revalidates /services", async () => {
    const db = installInMemorySupabase({
      services: [
        {
          id: SVC_A,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
        },
      ],
    });

    await deleteService(SVC_A);

    expect(db.tables.services).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it("[NG] blocks non-clinic_user staff from accessing services", async () => {
    vi.mocked(getCurrentStaff).mockResolvedValueOnce({
      user: { id: "admin-1" } as never,
      staff: {
        id: "admin-1",
        clinic_id: null,
        clinic_name: "",
        first_name: "Platform",
        last_name: "Admin",
        role: "platform_admin",
        clinic_role: null,
      },
    });

    await expect(getServices()).rejects.toThrow(
      "You are not authorized to manage services.",
    );
  });

  it("[NG] blocks Clinic A staff from updating Clinic B's service", async () => {
    const db = installInMemorySupabase({
      services: [
        {
          id: SVC_B,
          clinic_id: CLINIC_B,
          name: "Clinic B Secret Service",
          duration: 30,
          rate: 500,
          status: "Active",
        },
      ],
    });

    await expect(
      updateService(SVC_B, { name: "Hijacked", duration: 30, rate: 1 }),
    ).rejects.toThrow("Service not found or you are not authorized to edit it.");
    expect(db.tables.services[0].name).toBe("Clinic B Secret Service");
  });

  it("[NG] blocks Clinic A staff from deleting Clinic B's service", async () => {
    const db = installInMemorySupabase({
      services: [
        {
          id: SVC_B,
          clinic_id: CLINIC_B,
          name: "Clinic B Secret Service",
          duration: 30,
          rate: 500,
          status: "Active",
        },
      ],
    });

    await expect(deleteService(SVC_B)).rejects.toThrow(
      "Service not found or you are not authorized to delete it.",
    );
    expect(db.tables.services).toHaveLength(1);
  });

  it("[NG] rejects case-insensitive duplicate service names within the same clinic", async () => {
    installInMemorySupabase({
      services: [
        {
          id: SVC_A,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
        },
      ],
    });

    await expect(
      createService({ name: "  CONSULTATION ", duration: 45, rate: 900 }),
    ).rejects.toThrow("A service with this name already exists.");
  });
});

