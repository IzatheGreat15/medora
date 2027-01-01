// @vitest-environment node
import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { CurrentStaff } from "@/lib/auth/types";
import {
  createService,
  deleteService,
  getServices,
  setServiceStatus,
  updateService,
  type ServiceInput,
  type ServiceStatus,
} from "@/app/(dashboard)/services/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction, nextRedirectError } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-4111-8111-111111111111";
const CLINIC_B = "22222222-2222-4222-8222-222222222222";
const STAFF_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_USER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ROLE_ALL = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ROLE_VIEW_ONLY = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const SVC_A1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const SVC_A2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const SVC_B1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";

type ClinicUserStaff = Extract<CurrentStaff, { role: "clinic_user" }>;

function makeUser(id: string): User {
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00Z",
  };
}

function mockStaffContext(
  overrides: Partial<ClinicUserStaff> = {},
  userId: string = overrides.id ?? STAFF_A,
) {
  const staff: ClinicUserStaff = {
    id: STAFF_A,
    clinic_id: CLINIC_A,
    clinic_name: "Clinic A",
    first_name: "Ana",
    last_name: "Reyes",
    role: "clinic_user",
    clinic_role: "staff",
    ...overrides,
  };
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: makeUser(userId),
    staff,
  });
}

function mockPlatformAdminContext(userId: string = ADMIN_USER) {
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: makeUser(userId),
    staff: {
      id: userId,
      clinic_id: null,
      clinic_name: "",
      first_name: "Platform",
      last_name: "Admin",
      role: "platform_admin",
      clinic_role: null,
    },
  });
}

function makePermissionTables(
  staffId: string,
  clinicId: string,
  permissions: string[],
  roleId: string = ROLE_ALL,
) {
  return {
    clinics: [{ id: clinicId, status: "active" }],
    roles: [{ id: roleId, clinic_id: clinicId, name: "Custom Role" }],
    staff_roles: [{ staff_id: staffId, role_id: roleId }],
    role_permissions: permissions.map((permission_key) => ({
      role_id: roleId,
      permission_key,
    })),
  };
}

describe("F2.3 Services Server Actions characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================================================
  // S2.3.1 Create a service
  // =========================================================================

  it("S2.3.1:T1 [OK] — createService trims name, strips extra runtime keys, persists boundaries & audit columns, and revalidates /services", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.create"]),
      services: [],
    });

    const payloadWithExtra = {
      name: "  General Consultation  ",
      duration: 1,
      rate: 0,
      clinic_id: CLINIC_B,
    } as ServiceInput;

    const first = await callAction(createService(payloadWithExtra));
    expect(first).toMatchObject({
      clinic_id: CLINIC_A,
      name: "General Consultation",
      duration: 1,
      rate: 0,
      status: "Active",
      created_by: STAFF_A,
      updated_by: STAFF_A,
    });

    const maxBoundary = await callAction(createService({
      name: "A".repeat(100),
      duration: 1440,
      rate: 99999999.99,
    }));
    expect(maxBoundary).toMatchObject({
      duration: 1440,
      rate: 99999999.99,
      status: "Active",
    });
    expect(db.tables.services).toHaveLength(2);
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it.each([
    { label: "missing name object", input: {} as ServiceInput, expected: "Invalid service details." },
    { label: "whitespace-only name", input: { name: "   ", duration: 30, rate: 500 }, expected: "Please enter a service name." },
    { label: "name exceeding 100 chars", input: { name: "S".repeat(101), duration: 30, rate: 500 }, expected: "The service name cannot exceed 100 characters." },
    { label: "duration < 1", input: { name: "Consult", duration: 0, rate: 500 }, expected: "Duration must be between 1 and 1440 minutes." },
    { label: "duration > 1440", input: { name: "Consult", duration: 1441, rate: 500 }, expected: "Duration must be between 1 and 1440 minutes." },
    { label: "non-integer duration", input: { name: "Consult", duration: 15.5, rate: 500 }, expected: "Duration must be between 1 and 1440 minutes." },
    { label: "negative rate", input: { name: "Consult", duration: 30, rate: -1 }, expected: "Please enter a valid, non-negative service rate." },
    { label: "NaN rate", input: { name: "Consult", duration: 30, rate: Number.NaN }, expected: "Please enter a valid, non-negative service rate." },
    { label: "Infinity rate", input: { name: "Consult", duration: 30, rate: Number.POSITIVE_INFINITY }, expected: "Please enter a valid, non-negative service rate." },
    { label: "rate exceeding max", input: { name: "Consult", duration: 30, rate: 100000000 }, expected: "Please enter a valid, non-negative service rate." },
  ])("S2.3.1:T2 [NG] — createService rejects $label without inserting rows", async ({ input, expected }) => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.create"]),
      services: [],
    });

    await expect(callAction(createService(input))).rejects.toThrow(expected);
    expect(db.tables.services).toHaveLength(0);
  });

  it("S2.3.1:T3 [NG] — NG-Auth: createService enforces three-way auth outcome (unauthenticated redirect, platform_admin, missing service.create)", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    await expect(
      callAction(createService({ name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("NEXT_REDIRECT");

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase({ services: [] });
    await expect(
      callAction(createService({ name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("You are not authorized to manage services.");
    expect(adminDb.tables.services).toHaveLength(0);

    mockStaffContext();
    const limitedDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.view"], ROLE_VIEW_ONLY),
      services: [],
    });
    await expect(
      callAction(createService({ name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow('You do not have permission ("service.create") to perform this action.');
    expect(limitedDb.tables.services).toHaveLength(0);
  });

  it("S2.3.1:T4 [NG] — createService maps non-unique insert DB errors via handleDatabaseError", async () => {
    mockStaffContext();
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["service.create"]),
        services: [],
      },
      { errors: { "services:insert": { code: "50000", message: "db write failed" } } },
    );

    await expect(
      callAction(createService({ name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("Something went wrong while saving services. Please try again.");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  // =========================================================================
  // S2.3.2 List and view services
  // =========================================================================

  it("S2.3.2:T1 [OK] — getServices returns only clinic services ordered newest-first with numeric duration and rate", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.view"]),
      services: [
        {
          id: SVC_A1,
          clinic_id: CLINIC_A,
          name: "Older Active",
          duration: "30",
          rate: "800.50",
          status: "Active",
          created_at: "2026-12-01T08:00:00Z",
          updated_at: "2026-12-01T08:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
        {
          id: SVC_A2,
          clinic_id: CLINIC_A,
          name: "Newer Inactive",
          duration: "45",
          rate: "1200",
          status: "Inactive",
          created_at: "2026-12-02T08:00:00Z",
          updated_at: "2026-12-02T08:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
        {
          id: SVC_B1,
          clinic_id: CLINIC_B,
          name: "Clinic B Service",
          duration: 60,
          rate: 2000,
          status: "Active",
          created_at: "2026-12-03T08:00:00Z",
          updated_at: "2026-12-03T08:00:00Z",
          created_by: "staff-b",
          updated_by: "staff-b",
        },
      ],
    });

    const list = await callAction(getServices());
    expect(list).toHaveLength(2);
    expect(list.map((s) => s.id)).toEqual([SVC_A2, SVC_A1]);
    expect(list[1].duration).toBe(30);
    expect(list[1].rate).toBe(800.5);
  });

  it("S2.3.2:T2 [NG] — getServices throws domain error on Supabase read failure", async () => {
    mockStaffContext();
    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["service.view"]),
      { errors: { "services:select": "connection dropped" } },
    );

    await expect(callAction(getServices())).rejects.toThrow("Unable to load services.");
  });

  it("S2.3.2:T3 [NG] — NG-Auth: getServices enforces three-way auth outcome", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    await expect(callAction(getServices())).rejects.toThrow("NEXT_REDIRECT");

    mockPlatformAdminContext();
    installInMemorySupabase({ services: [] });
    await expect(callAction(getServices())).rejects.toThrow("You are not authorized to manage services.");

    mockStaffContext();
    installInMemorySupabase(makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_VIEW_ONLY));
    await expect(callAction(getServices())).rejects.toThrow(
      'You do not have permission ("service.view") to perform this action.',
    );
  });

  // =========================================================================
  // S2.3.3 Update a service
  // =========================================================================

  it("S2.3.3:T1 [OK] — updateService trims name, preserves status, updates updated_by, and revalidates /services", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      services: [
        {
          id: SVC_A1,
          clinic_id: CLINIC_A,
          name: "Old Name",
          duration: 30,
          rate: 800,
          status: "Inactive",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          created_by: "other-staff",
          updated_by: "other-staff",
        },
      ],
    });

    const updated = await callAction(updateService(SVC_A1, {
      name: "  Updated Consult  ",
      duration: 60,
      rate: 1500,
    }));

    expect(updated).toMatchObject({
      id: SVC_A1,
      name: "Updated Consult",
      duration: 60,
      rate: 1500,
      status: "Inactive",
      updated_by: STAFF_A,
    });
    expect(db.tables.services[0].updated_by).toBe(STAFF_A);
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it.each([
    { label: "empty serviceId", serviceId: "", input: { name: "X", duration: 30, rate: 500 }, expected: "Invalid service ID." },
    { label: "blank name", serviceId: SVC_A1, input: { name: "  ", duration: 30, rate: 500 }, expected: "Please enter a service name." },
    { label: "invalid duration", serviceId: SVC_A1, input: { name: "X", duration: 0, rate: 500 }, expected: "Duration must be between 1 and 1440 minutes." },
    { label: "negative rate", serviceId: SVC_A1, input: { name: "X", duration: 30, rate: -5 }, expected: "Please enter a valid, non-negative service rate." },
  ])("S2.3.3:T2 [NG] — updateService rejects $label cleanly", async ({ serviceId, input, expected }) => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Original", duration: 30, rate: 500, status: "Active" }],
    });

    await expect(callAction(updateService(serviceId, input))).rejects.toThrow(expected);
  });

  it("S2.3.3:T3 [NG] — updateService propagates lookup and update database errors", async () => {
    mockStaffContext();
    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      { errors: { "services:select": "lookup failed" } },
    );
    await expect(
      callAction(updateService(SVC_A1, { name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("Unable to validate the service.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
        services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Consult", duration: 30, rate: 500, status: "Active" }],
      },
      { errors: { "services:update": { code: "50000", message: "write err" } } },
    );
    await expect(
      callAction(updateService(SVC_A1, { name: "Consult", duration: 45, rate: 600 })),
    ).rejects.toThrow("Something went wrong while saving services. Please try again.");
  });

  it("S2.3.3:T4 [NG] — NG-Auth: updateService enforces three-way auth outcome", async () => {
    const seedService = () => ({
      services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Original", duration: 30, rate: 500, status: "Active" }],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedService());
    await expect(
      callAction(updateService(SVC_A1, { name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.services[0].name).toBe("Original");

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedService());
    await expect(
      callAction(updateService(SVC_A1, { name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("You are not authorized to manage services.");
    expect(adminDb.tables.services[0].name).toBe("Original");

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.view"], ROLE_VIEW_ONLY),
      ...seedService(),
    });
    await expect(
      callAction(updateService(SVC_A1, { name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow('You do not have permission ("service.update") to perform this action.');
    expect(viewOnlyDb.tables.services[0].name).toBe("Original");
  });

  it("S2.3.3:T5 [NG] — NG-Tenant: updateService rejects unknown or foreign clinic serviceId", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      services: [{ id: SVC_B1, clinic_id: CLINIC_B, name: "Foreign Svc", duration: 30, rate: 500, status: "Active" }],
    });

    await expect(
      callAction(updateService(SVC_B1, { name: "Hijacked", duration: 45, rate: 1 })),
    ).rejects.toThrow("Service not found or you are not authorized to edit it.");
    await expect(
      callAction(updateService(SVC_A1, { name: "Missing", duration: 45, rate: 1 })),
    ).rejects.toThrow("Service not found or you are not authorized to edit it.");
    expect(db.tables.services[0].name).toBe("Foreign Svc");
  });

  // =========================================================================
  // S2.3.4 Activate or deactivate a service
  // =========================================================================

  it("S2.3.4:T1 [OK] — setServiceStatus toggles Active <-> Inactive with updated_by and revalidates /services", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Consult", duration: 30, rate: 500, status: "Active" }],
    });

    await callAction(setServiceStatus(SVC_A1, "Inactive"));
    expect(db.tables.services[0]).toMatchObject({ status: "Inactive", updated_by: STAFF_A });

    await callAction(setServiceStatus(SVC_A1, "Active"));
    expect(db.tables.services[0]).toMatchObject({ status: "Active", updated_by: STAFF_A });
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });

  it("S2.3.4:T2 [NG] — setServiceStatus rejects empty serviceId and invalid status", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Consult", status: "Active" }],
    });

    await expect(callAction(setServiceStatus("", "Inactive"))).rejects.toThrow("Invalid service ID.");
    await expect(
      callAction(setServiceStatus(SVC_A1, "Archived" as unknown as ServiceStatus)),
    ).rejects.toThrow("Invalid service status.");
  });

  it("S2.3.4:T3 [NG] — setServiceStatus throws domain error on DB failure", async () => {
    mockStaffContext();
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
        services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Consult", status: "Active" }],
      },
      { errors: { "services:update": "status write failed" } },
    );

    await expect(callAction(setServiceStatus(SVC_A1, "Inactive"))).rejects.toThrow(
      "Unable to update service status.",
    );
  });

  it("S2.3.4:T4 [NG] — NG-Auth: setServiceStatus enforces three-way auth outcome", async () => {
    const seedService = () => ({
      services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Consult", duration: 30, rate: 500, status: "Active" }],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedService());
    await expect(callAction(setServiceStatus(SVC_A1, "Inactive"))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.services[0].status).toBe("Active");

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedService());
    await expect(callAction(setServiceStatus(SVC_A1, "Inactive"))).rejects.toThrow(
      "You are not authorized to manage services.",
    );
    expect(adminDb.tables.services[0].status).toBe("Active");

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.view"], ROLE_VIEW_ONLY),
      ...seedService(),
    });
    await expect(callAction(setServiceStatus(SVC_A1, "Inactive"))).rejects.toThrow(
      'You do not have permission ("service.update") to perform this action.',
    );
    expect(viewOnlyDb.tables.services[0].status).toBe("Active");
  });

  it("S2.3.4:T5 [NG] — NG-Tenant: setServiceStatus denies foreign or unknown serviceId", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
      services: [{ id: SVC_B1, clinic_id: CLINIC_B, name: "Foreign", status: "Active" }],
    });

    await expect(callAction(setServiceStatus(SVC_B1, "Inactive"))).rejects.toThrow(
      "Service not found or you are not authorized to update it.",
    );
    expect(db.tables.services[0].status).toBe("Active");
  });

  // =========================================================================
  // S2.3.5 Delete a service
  // =========================================================================

  it("S2.3.5:T1 [OK] — deleteService deletes only the matching clinic service and revalidates /services", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.delete"]),
      services: [
        { id: SVC_A1, clinic_id: CLINIC_A, name: "Target" },
        { id: SVC_A2, clinic_id: CLINIC_A, name: "Sibling" },
        { id: SVC_B1, clinic_id: CLINIC_B, name: "Foreign" },
      ],
    });

    await callAction(deleteService(SVC_A1));
    expect(db.tables.services.map((s) => s.id)).toEqual([SVC_A2, SVC_B1]);
    expect(revalidatePath).toHaveBeenCalledWith("/services");
  });

  it("S2.3.5:T2 [NG] — deleteService rejects invalid serviceId and DB deletion errors", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.delete"]),
      services: [],
    });
    await expect(callAction(deleteService(""))).rejects.toThrow("Invalid service ID.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["service.delete"]),
        services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Referenced" }],
      },
      { errors: { "services:delete": "FK violation" } },
    );
    await expect(callAction(deleteService(SVC_A1))).rejects.toThrow(
      "Unable to delete this service. It may be referenced by existing records.",
    );
  });

  it("S2.3.5:T3 [NG] — NG-Auth: deleteService enforces three-way auth outcome", async () => {
    const seedService = () => ({
      services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Consult", duration: 30, rate: 500, status: "Active" }],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedService());
    await expect(callAction(deleteService(SVC_A1))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.services).toHaveLength(1);

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedService());
    await expect(callAction(deleteService(SVC_A1))).rejects.toThrow(
      "You are not authorized to manage services.",
    );
    expect(adminDb.tables.services).toHaveLength(1);

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.view"], ROLE_VIEW_ONLY),
      ...seedService(),
    });
    await expect(callAction(deleteService(SVC_A1))).rejects.toThrow(
      'You do not have permission ("service.delete") to perform this action.',
    );
    expect(viewOnlyDb.tables.services).toHaveLength(1);
  });

  it("S2.3.5:T4 [NG] — NG-Tenant: deleteService denies foreign clinic or missing serviceId", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.delete"]),
      services: [{ id: SVC_B1, clinic_id: CLINIC_B, name: "Foreign" }],
    });

    await expect(callAction(deleteService(SVC_B1))).rejects.toThrow(
      "Service not found or you are not authorized to delete it.",
    );
    await expect(callAction(deleteService(SVC_A1))).rejects.toThrow(
      "Service not found or you are not authorized to delete it.",
    );
    expect(db.tables.services).toHaveLength(1);
  });

  // =========================================================================
  // S2.3.6 Keep service names distinct
  // =========================================================================

  it("S2.3.6:T1 [OK] — updateService permits self-recasing and createService allows same name across distinct clinics", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.create", "service.update"]),
      services: [
        { id: SVC_A1, clinic_id: CLINIC_A, name: "Consultation", duration: 30, rate: 500, status: "Active" },
        { id: SVC_B1, clinic_id: CLINIC_B, name: "Shared Service", duration: 30, rate: 500, status: "Active" },
      ],
    });

    const recased = await callAction(updateService(SVC_A1, {
      name: "consultation",
      duration: 30,
      rate: 500,
    }));
    expect(recased.name).toBe("consultation");

    const crossClinicSame = await callAction(createService({
      name: "Shared Service",
      duration: 45,
      rate: 700,
    }));
    expect(crossClinicSame.clinic_id).toBe(CLINIC_A);
    expect(crossClinicSame.name).toBe("Shared Service");
    expect(db.tables.services).toHaveLength(3);
  });

  it("S2.3.6:T2 [NG] — createService and updateService reject case-insensitive duplicates within same clinic", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["service.create", "service.update"]),
      services: [
        { id: SVC_A1, clinic_id: CLINIC_A, name: "Consultation", duration: 30, rate: 500, status: "Active" },
        { id: SVC_A2, clinic_id: CLINIC_A, name: "Follow-Up", duration: 15, rate: 300, status: "Active" },
      ],
    });

    await expect(
      callAction(createService({ name: "  CONSULTATION  ", duration: 45, rate: 900 })),
    ).rejects.toThrow("A service with this name already exists.");

    await expect(
      callAction(updateService(SVC_A1, { name: "follow-up", duration: 30, rate: 500 })),
    ).rejects.toThrow("A service with this name already exists.");
  });

  it("S2.3.6:T3 [NG] — duplicate pre-check DB failures and Postgres 23505 race errors surface exact messages", async () => {
    mockStaffContext();
    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["service.create"]),
      { errors: { "services:select": "ilike err" } },
    );
    await expect(
      callAction(createService({ name: "Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("Unable to validate the service name.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["service.create"]),
        services: [],
      },
      { errors: { "services:insert": { code: "23505", message: "services_clinic_name_unique" } } },
    );
    await expect(
      callAction(createService({ name: "Race Consult", duration: 30, rate: 500 })),
    ).rejects.toThrow("A service with this name already exists.");

    let svcSelectCount = 0;
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["service.update"]),
        services: [{ id: SVC_A1, clinic_id: CLINIC_A, name: "Old", duration: 30, rate: 500, status: "Active" }],
      },
      {
        errorForCall: (call) => {
          if (call.table === "services" && call.operation === "select") {
            svcSelectCount += 1;
            if (svcSelectCount === 2) return "dup lookup fail";
          }
          return null;
        },
      },
    );
    await expect(
      callAction(updateService(SVC_A1, { name: "New", duration: 30, rate: 500 })),
    ).rejects.toThrow("Unable to validate the service name.");
  });
});
