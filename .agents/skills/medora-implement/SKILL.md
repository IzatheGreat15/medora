---
name: medora-implement
description: Use when implementing or changing Medora application code (app/, components/, lib/, supabase/migrations/) — Coder role, bug fixes, Server Actions, Route Handlers, Supabase queries. Covers tenancy/RLS-bypass invariants, Asia/Manila time, Next.js 16 cacheComponents rules, and scope limits.
---

# Medora implementation (Coder, Gate 4)

## 1. Scope
- Smallest production change that makes the approved failing tests pass. **Never edit tests to fit the code.**
- Stay inside the story's `paths`; no unrelated routes, modules, or migrations.
- No production placeholders (`return null`, `throw "Not implemented"`) just to satisfy imports — doubles belong in test setup.
- Retrofit loop: **zero production changes** (Coder is not used).

## 2. Tenancy (hard invariant, T8)
`createSupabaseAdmin()` (`lib/supabase/admin.ts`) and `createRecord`/`updateRecord` (`lib/db/audited-mutations.ts`) use the service-role key and **bypass RLS**. Therefore every clinic-scoped read/write must:
1. Resolve the caller first (`getCurrentStaff()` / `requireClinicUser()` / `requirePermission()` in `lib/auth/`).
2. Scope by tenant explicitly:
```ts
const { staff } = await getCurrentStaff();
const supabase = createSupabaseAdmin();
const { data } = await supabase
  .from("bookings")
  .select("id, status")
  .eq("clinic_id", staff.clinic_id)   // never omit
  .eq("id", bookingId)
  .single();

await updateRecord({
  table: "bookings",
  values: { status: "confirmed" },
  match: { id: bookingId, clinic_id: staff.clinic_id }, // tenant in match
});

await createRecord({ table: "services", values: { ...input, clinic_id: staff.clinic_id } });
```
3. Ship with `[NG]` NG-Auth and NG-Tenant tests (written by Test Author; confirm they exist).

## 3. Domain
- Clinic business dates/times use `Asia/Manila` (e.g. `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" })`). Never rely on server-local time for slot/day boundaries.
- Email: code paths must honor `EMAIL_TRANSPORT=sink` in tests; never hardcode Gmail sends.

## 4. Server Action result contract (T12)
Production React hides thrown Server Action messages ("Minified React error #441"), so client-callable actions never throw to the client:
```ts
import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";

export async function getThing(id: string): Promise<ActionResult<Thing>> {
  return runAction(async () => {
    const { staff } = await requirePermission("thing.view");
    // ...tenant-scoped query...
    if (error) throw new Error(error.message);            // internal → logged, generic message returned
    if (!data) throw new ActionError("Thing not found."); // user-facing → returned verbatim
    return data;
  });
}

// client component
const thing = unwrapActionResult(await getThing(id)); // throws client-side Error with the safe message
```
- Only `ActionError` messages reach the browser; never put raw Supabase/Auth text in an `ActionError` (map known codes, e.g. `email_exists`, to friendly text).
- An action called by another action or a server component shares a non-exported throwing helper (see `loadPublicBookingOptions`).
- `useActionState` form actions keep their own state shape.

## 5. Next.js 16 (cacheComponents + partialPrefetching)
- Always `await params` / `await searchParams` (they are Promises).
- Uncached dynamic reads (cookies, headers, per-request DB) go inside `<Suspense>` or a `"use cache"` function.
- Read `node_modules/next/dist/docs/` **only** for unfamiliar Next 16 APIs (`"use cache"`, routing/proxy), by targeted file.

## 6. Deterministic checks (run, don't eyeball)
```
node .agents/skills/medora-implement/scripts/check-tenancy.mjs            # git-changed files in app/ lib/ components/
node .agents/skills/medora-implement/scripts/check-tenancy.mjs lib/booking # explicit paths
```
Heuristic: ERROR when a file calls `createSupabaseAdmin(`/`createRecord(`/`updateRecord(` and touches a table but never mentions `clinic_id`; WARN when a file formats dates without `Asia/Manila`. Treat findings as prompts to verify, not proof. Files that are intentionally cross-tenant (platform admin, auth bootstrap) may be listed with justification in the PR/report.

Then run focused tests only (inner loop); full regression + lint + build is the Verifier's job (load `medora-verify`).

## 7. Circuit breaker (O14)
Same error twice → stop and escalate a brief (failing assertion + minimal context) to the supervisor/user.

Statute wins on conflict; read only the linked heading.

## Sources
- docs/agentic_workflows/testing_strategy.md#E2E journey design
- docs/agentic_workflows/testing_strategy.md#Isolation
- docs/agentic_workflows/orchestration.md#Supervisor–Worker architecture (O14)
- docs/agentic_workflows/orchestration.md#Upstream vs. downstream review tiering (O13)
- docs/agentic_workflows/retrofit_existing_features.md#How the retrofit loop differs
