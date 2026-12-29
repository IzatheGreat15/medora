// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  AUDIT_ACTOR_ID_HEADER,
  AUDIT_ACTOR_KIND_HEADER,
  auditActorHeaders,
} from "@/lib/supabase/admin";

const STAFF_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("auditActorHeaders", () => {
  it("[OK] a staff actor sends only the actor ID header", () => {
    expect(auditActorHeaders({ actorId: STAFF_ID })).toEqual({
      [AUDIT_ACTOR_ID_HEADER]: STAFF_ID,
    });
  });

  it("[OK] a public actor sends only the actor kind header", () => {
    expect(auditActorHeaders({ actorKind: "public" })).toEqual({
      [AUDIT_ACTOR_KIND_HEADER]: "public",
    });
  });

  it("[OK] no actor sends no audit headers (logged as system)", () => {
    expect(auditActorHeaders()).toEqual({});
  });

  it("[NG] a non-UUID actor ID is rejected instead of being sent", () => {
    expect(() => auditActorHeaders({ actorId: "staff-1" })).toThrow(/valid UUID/);
  });
});
