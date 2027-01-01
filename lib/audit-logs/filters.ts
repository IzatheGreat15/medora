import { ActionError } from "@/lib/actions/result";
import {
  AUDIT_ACTIONS,
  AUDIT_ACTOR_KINDS,
  AUDIT_RECORD_TYPES,
  type AuditAction,
  type AuditActorKind,
  type AuditLogFilters,
  type AuditRecordType,
} from "./types";

export type ParsedAuditLogFilters = {
  /** Inclusive lower bound: 00:00 Asia/Manila on `from`. */
  fromUtc?: string;
  /** Exclusive upper bound: 00:00 Asia/Manila on the day after `to`. */
  toUtcExclusive?: string;
  recordType?: AuditRecordType;
  action?: AuditAction;
  actorStaffId?: string;
  actorRole?: AuditActorKind;
};

const FILTER_KEYS = ["from", "to", "recordType", "actor", "action"] as const;

// Asia/Manila is UTC+8 with no daylight saving time.
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/** Keeps only the known, non-empty filter fields (drops anything extra). */
export function normalizeAuditLogFilters(input: AuditLogFilters | undefined): AuditLogFilters {
  const normalized: AuditLogFilters = {};
  for (const key of FILTER_KEYS) {
    const value = clean(input?.[key]);
    if (value !== undefined) normalized[key] = value;
  }
  return normalized;
}

/** Milliseconds of 00:00 Asia/Manila on a YYYY-MM-DD date, or null if invalid. */
function manilaMidnightMs(value: string, dayOffset = 0): number | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return Date.UTC(year, month - 1, day + dayOffset) - MANILA_OFFSET_MS;
}

/** Validates filter input; throws a user-facing ActionError on bad values. */
export function parseAuditLogFilters(
  input: AuditLogFilters | undefined,
): ParsedAuditLogFilters {
  const filters = normalizeAuditLogFilters(input);
  const parsed: ParsedAuditLogFilters = {};

  let fromMs: number | null = null;
  if (filters.from !== undefined) {
    fromMs = manilaMidnightMs(filters.from);
    if (fromMs === null) throw new ActionError("Enter a valid start date (YYYY-MM-DD).");
    parsed.fromUtc = new Date(fromMs).toISOString();
  }

  if (filters.to !== undefined) {
    const toStartMs = manilaMidnightMs(filters.to);
    if (toStartMs === null) throw new ActionError("Enter a valid end date (YYYY-MM-DD).");
    if (fromMs !== null && fromMs > toStartMs) {
      throw new ActionError("The start date must be on or before the end date.");
    }
    parsed.toUtcExclusive = new Date(manilaMidnightMs(filters.to, 1)!).toISOString();
  }

  if (filters.recordType !== undefined) {
    if (!(AUDIT_RECORD_TYPES as readonly string[]).includes(filters.recordType)) {
      throw new ActionError("Choose a valid record type.");
    }
    parsed.recordType = filters.recordType as AuditRecordType;
  }

  if (filters.action !== undefined) {
    if (!(AUDIT_ACTIONS as readonly string[]).includes(filters.action)) {
      throw new ActionError("Choose a valid action.");
    }
    parsed.action = filters.action as AuditAction;
  }

  if (filters.actor !== undefined) {
    if ((AUDIT_ACTOR_KINDS as readonly string[]).includes(filters.actor)) {
      parsed.actorRole = filters.actor as AuditActorKind;
    } else if (UUID_PATTERN.test(filters.actor)) {
      parsed.actorStaffId = filters.actor;
    } else {
      throw new ActionError("Choose a valid person.");
    }
  }

  return parsed;
}

const SEARCH_PARAM_KEYS: Record<(typeof FILTER_KEYS)[number], string> = {
  from: "from",
  to: "to",
  recordType: "type",
  actor: "actor",
  action: "action",
};

type SearchParamsLike = { get(name: string): string | null };

/** Reads filters and page from the URL; invalid filters are dropped and flagged. */
export function readAuditLogSearchParams(searchParams: SearchParamsLike): {
  filters: AuditLogFilters;
  page: number;
  invalid: boolean;
} {
  const raw: AuditLogFilters = {};
  for (const key of FILTER_KEYS) {
    const value = searchParams.get(SEARCH_PARAM_KEYS[key]);
    if (value !== null) raw[key] = value;
  }
  const pageValue = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageValue) && pageValue >= 1 ? pageValue : 1;

  try {
    parseAuditLogFilters(raw);
    return { filters: normalizeAuditLogFilters(raw), page, invalid: false };
  } catch {
    return { filters: {}, page: 1, invalid: true };
  }
}

export function buildAuditLogSearchParams(
  filters: AuditLogFilters,
  page: number,
): string {
  const params = new URLSearchParams();
  const normalized = normalizeAuditLogFilters(filters);
  for (const key of FILTER_KEYS) {
    const value = normalized[key];
    if (value !== undefined) params.set(SEARCH_PARAM_KEYS[key], value);
  }
  params.set("page", String(page));
  return params.toString();
}
