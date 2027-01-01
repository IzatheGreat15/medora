
"use server";


import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";
import { requirePermission } from "@/lib/auth/require-permission";
import { createRecord } from "@/lib/db/audited-mutations";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { DoctorTableItem } from "@/components/doctor/DoctorsTable";

export type BranchStatus = "Active" | "Inactive";

export type Branch = {
  id: string;
  clinic_id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string | null;
  status: BranchStatus;
  opening_hours: Record<
    string,
    { open: boolean; start: string; end: string }
  >;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  doctors: number;
};

type BranchInput = {
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  status?: BranchStatus;
  openingHours?: Record<
    string,
    { open: boolean; start: string; end: string }
  >;
};

export async function getBranches(): Promise<ActionResult<Branch[]>> {
  return runAction(async () => {
    const { staff } = await requirePermission("branch.view");
    const supabase = createSupabaseAdmin({ actorId: staff.id });

    const { data, error } = await supabase
      .from("branches")
      .select(`
      id,
      clinic_id,
      name,
      code,
      address,
      phone,
      email,
      status,
      opening_hours,
      created_at,
      updated_at,
      created_by,
      updated_by,
      doctor_branches (
        doctor_id
      )
    `)
      .eq("clinic_id", staff.clinic_id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load branches:", error.message);
      throw new ActionError("Unable to load branches.");
    }

    return (data ?? []).map((branch) => {
      const uniqueDoctorIds = new Set(
        (branch.doctor_branches ?? []).map((assignment) => assignment.doctor_id)
      );

      return {
        ...branch,
        opening_hours: branch.opening_hours ?? {},
        doctors: uniqueDoctorIds.size,
      };
    }) as Branch[];
  });
}

export async function createBranch(input: BranchInput) {
  return runAction(async () => {
    const { staff } = await requirePermission("branch.create");

    // Only allow the fields supported by the form.
    const name = input.name.trim();
    const code = input.code.trim();
    const address = input.address.trim();
    const phone = input.phone.trim();
    const email = input.email.trim();

    if (!name || !code || !address || !phone) {
      throw new ActionError("Please complete all required branch fields.");
    }

    if (name.length > 150 || code.length > 50) {
      throw new ActionError("The branch name or code is too long.");
    }

    if (!["Active", "Inactive"].includes(input.status ?? "Active")) {
      throw new ActionError("Invalid branch status.");
    }

    const supabase = createSupabaseAdmin({ actorId: staff.id });

    // Ensure the branch code is unique within this clinic.
    const { data: existingBranch, error: lookupError } = await supabase
      .from("branches")
      .select("id")
      .eq("clinic_id", staff.clinic_id)
      .eq("code", code)
      .maybeSingle();

    if (lookupError) {
      console.error("Failed to check branch code:", lookupError.message);
      throw new ActionError("Unable to validate the branch code.");
    }

    if (existingBranch) {
      throw new ActionError("This branch code is already in use.");
    }

    const branch = await createRecord({
      table: "branches",
      values: {
        clinic_id: staff.clinic_id,
        name,
        code,
        address,
        phone,
        email: email || null,
        status: input.status ?? "Active",
        ...(input.openingHours
          ? { opening_hours: input.openingHours }
          : {}),
      },
    });

    return { success: true, branch };
  });
}


export async function getBranchById(
  branchId: string
): Promise<ActionResult<Branch & { doctorList: DoctorTableItem[] }>> {
  return runAction(async () => {
    const { staff } = await requirePermission("branch.view");

    if (!branchId || typeof branchId !== "string") {
      throw new ActionError("Invalid branch ID.");
    }

    const supabase = createSupabaseAdmin({ actorId: staff.id });

    const { data, error } = await supabase
      .from("branches")
      .select(
        "id, clinic_id, name, code, address, phone, email, status, opening_hours, created_at, updated_at, created_by, updated_by"
      )
      .eq("id", branchId)
      .eq("clinic_id", staff.clinic_id)
      .maybeSingle();

    if (error) {
      console.error("Failed to load branch:", error.message);
      throw new ActionError("Unable to load branch details.");
    }

    if (!data) {
      throw new ActionError(
        "Branch not found or you are not authorized to access it."
      );
    }

    const { data: doctorAssignments, error: doctorsError } = await supabase
      .from("doctor_branches")
      .select(`
      doctor_id,
      doctors (
        id,
        name,
        specialty,
        email,
        phone,
        status
      )
    `)
      .eq("clinic_id", staff.clinic_id)
      .eq("branch_id", branchId);

    if (doctorsError) {
      console.error("Failed to load branch doctors:", doctorsError.message);
      throw new ActionError("Unable to load branch doctors.");
    }

    const doctorMap = new Map<string, DoctorTableItem>();

    (doctorAssignments ?? []).forEach((assignment) => {
      // Supabase may return the related doctors as an array.
      const relatedDoctors = assignment.doctors;

      (Array.isArray(relatedDoctors)
        ? relatedDoctors
        : relatedDoctors
          ? [relatedDoctors]
          : []
      ).forEach((doctor) => {
        doctorMap.set(doctor.id, {
          id: doctor.id,
          name: doctor.name,
          specialty: doctor.specialty,
          email: doctor.email ?? "",
          phone: doctor.phone ?? "",
          status: doctor.status,
          branches: [],
        });
      });
    });

    const doctorList = Array.from(doctorMap.values());

    return {
      ...data,
      opening_hours: data.opening_hours ?? {},
      doctors: doctorList.length,
      doctorList,
    } as Branch & { doctorList: DoctorTableItem[] };
  });
}

export async function updateBranch(
  branchId: string,
  input: BranchInput
): Promise<ActionResult<{ success: true }>> {
  return runAction(async () => {
    const { staff } = await requirePermission("branch.update");

    if (!branchId || typeof branchId !== "string") {
      throw new ActionError("Invalid branch ID.");
    }

    const name = input.name.trim();
    const address = input.address.trim();
    const phone = input.phone.trim();
    const email = input.email.trim();

    if (!name || !address || !phone) {
      throw new ActionError("Please complete all required branch fields.");
    }

    if (name.length > 150) {
      throw new ActionError("The branch name is too long.");
    }

    if (!["Active", "Inactive"].includes(input.status ?? "Active")) {
      throw new ActionError("Invalid branch status.");
    }

    const supabase = createSupabaseAdmin({ actorId: staff.id });

    const { data: existingBranch, error: lookupError } = await supabase
      .from("branches")
      .select("id")
      .eq("id", branchId)
      .eq("clinic_id", staff.clinic_id)
      .maybeSingle();

    if (lookupError) {
      console.error("Failed to find branch:", lookupError.message);
      throw new ActionError("Unable to validate the branch.");
    }

    if (!existingBranch) {
      throw new ActionError("Branch not found or you are not authorized to edit it.");
    }

    const { error } = await supabase
      .from("branches")
      .update({
        name,
        address,
        phone,
        email: email || null,
        status: input.status ?? "Active",
        ...(input.openingHours
          ? { opening_hours: input.openingHours }
          : {}),
        updated_by: staff.id,
      })
      .eq("id", branchId)
      .eq("clinic_id", staff.clinic_id);

    if (error) {
      console.error("Failed to update branch:", error.message);
      throw new ActionError(
        error.code === "23505"
          ? "A branch with these details already exists."
          : "Unable to save branch changes."
      );
    }

    return { success: true };
  });
}

export async function deleteBranch(branchId: string) {
  return runAction(async () => {
    const { staff } = await requirePermission("branch.delete");

    if (!branchId || typeof branchId !== "string") {
      throw new ActionError("Invalid branch ID.");
    }

    const supabase = createSupabaseAdmin({ actorId: staff.id });

    // Clinic scoping prevents deleting another clinic's branch.
    const { data: branch, error: lookupError } = await supabase
      .from("branches")
      .select("id")
      .eq("id", branchId)
      .eq("clinic_id", staff.clinic_id)
      .maybeSingle();

    if (lookupError) {
      console.error("Failed to find branch:", lookupError.message);
      throw new ActionError("Unable to find the branch.");
    }

    if (!branch) {
      throw new ActionError("Branch not found or you are not authorized to delete it.");
    }

    const { error } = await supabase
      .from("branches")
      .delete()
      .eq("id", branchId)
      .eq("clinic_id", staff.clinic_id);

    if (error) {
      console.error("Failed to delete branch:", error.message);
      throw new ActionError(
        "Unable to delete this branch. Check whether it has related records."
      );
    }

    return { success: true };
  });
}

export async function getBranchLimit(): Promise<ActionResult<number>> {
  return runAction(async () => {
    const { admin: supabase, clinicId } = await requirePermission("branch.view");

    const { data: clinic, error: clinicError } = await supabase
      .from("clinics")
      .select("subscription_plan_id")
      .eq("id", clinicId)
      .single();

    if (clinicError) throw new Error(clinicError.message);

    if (!clinic.subscription_plan_id) return 0;

    const { data: plan, error: planError } = await supabase
      .from("subscription_plans")
      .select("max_branches")
      .eq("id", clinic.subscription_plan_id)
      .single();

    if (planError) throw new Error(planError.message);

    return plan.max_branches ?? 0;
  });
}
