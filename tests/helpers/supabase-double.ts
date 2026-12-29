import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

export type Row = Record<string, unknown>;
export type FilterOp =
  | "eq"
  | "neq"
  | "in"
  | "not"
  | "is"
  | "ilike"
  | "gte"
  | "gt"
  | "lte"
  | "lt"
  | "match";

export type Filter = [FilterOp, string, unknown, unknown?];

export type QueryCall = {
  table: string;
  operation: "select" | "insert" | "upsert" | "update" | "delete";
  selected?: string;
  selectOptions?: { count?: "exact"; head?: boolean };
  filters: Filter[];
  insert?: Row | Row[];
  upsert?: Row | Row[];
  upsertOptions?: { onConflict?: string };
  update?: Row;
  order?: { column: string; ascending: boolean };
  /** Every `.order()` call in sequence; rows are sorted by all of them. */
  orders?: { column: string; ascending: boolean }[];
  limit?: number;
  /** Inclusive `[from, to]` row offsets from `.range()`. */
  range?: [number, number];
};

export type DoubleError = string | { code?: string; message: string };

export type DoubleOptions = {
  errors?: Record<string, DoubleError>;
  errorForCall?: (call: QueryCall) => DoubleError | null | undefined;
  returnNoUpdatedRow?: boolean;
};

type QueryResult = {
  data: Row | Row[] | null;
  count?: number | null;
  error: { code?: string; message: string } | null;
};

function normalizeError(err: DoubleError): { code?: string; message: string } {
  return typeof err === "string" ? { message: err } : err;
}

const PGRST116_ERROR = {
  code: "PGRST116",
  message: "JSON object requested, multiple (or no) rows returned",
};

type SingleMode = false | "single" | "maybeSingle";

function finalizeRows(
  resultRows: Row[],
  singleMode: SingleMode,
  exactCount?: number,
): QueryResult {
  if (singleMode === "single") {
    if (resultRows.length !== 1) {
      return { data: null, count: null, error: PGRST116_ERROR };
    }
    return { data: resultRows[0], count: 1, error: null };
  }
  if (singleMode === "maybeSingle") {
    if (resultRows.length > 1) {
      return { data: null, count: null, error: PGRST116_ERROR };
    }
    return {
      data: resultRows[0] ?? null,
      count: resultRows.length,
      error: null,
    };
  }
  return {
    data: resultRows,
    count: exactCount ?? resultRows.length,
    error: null,
  };
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function getNestedValue(row: Row, key: string, tables: Record<string, Row[]>): unknown {
  if (!key.includes(".")) return row[key];
  const [relation, column] = key.split(".");
  if (relation === "bookings" && row.booking_id) {
    const parent = (tables.bookings ?? []).find((b) => b.id === row.booking_id);
    return parent?.[column];
  }
  const embedded = row[relation];
  if (embedded && typeof embedded === "object" && !Array.isArray(embedded)) {
    return (embedded as Row)[column];
  }
  return undefined;
}

function matchesFilter(
  row: Row,
  [op, key, value, extra]: Filter,
  tables: Record<string, Row[]>,
): boolean {
  const actual = getNestedValue(row, key, tables);

  switch (op) {
    case "eq":
      return actual === value;
    case "neq":
      return actual !== value;
    case "is":
      return actual === value;
    case "in":
      return Array.isArray(value) && value.includes(actual);
    case "not": {
      if (value === "in" && typeof extra === "string") {
        const list = extra
          .replace(/[()"]/g, "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        return !list.includes(String(actual));
      }
      if (value === "is") {
        return actual !== extra;
      }
      return actual !== value;
    }
    case "ilike": {
      if (actual === null || actual === undefined) return false;
      const escaped = String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = escaped.replace(/%/g, ".*").replace(/_/g, ".");
      return new RegExp(`^${pattern}$`, "is").test(String(actual));
    }
    case "gte": {
      if (
        actual === null ||
        actual === undefined ||
        value === null ||
        value === undefined
      ) {
        return false;
      }
      const actualNum = toFiniteNumber(actual);
      const valueNum = toFiniteNumber(value);
      if (actualNum !== null && valueNum !== null) {
        return actualNum >= valueNum;
      }
      return String(actual) >= String(value);
    }
    case "gt":
    case "lt": {
      if (
        actual === null ||
        actual === undefined ||
        value === null ||
        value === undefined
      ) {
        return false;
      }
      const actualNum = toFiniteNumber(actual);
      const valueNum = toFiniteNumber(value);
      if (actualNum !== null && valueNum !== null) {
        return op === "gt" ? actualNum > valueNum : actualNum < valueNum;
      }
      return op === "gt"
        ? String(actual) > String(value)
        : String(actual) < String(value);
    }
    case "lte": {
      if (
        actual === null ||
        actual === undefined ||
        value === null ||
        value === undefined
      ) {
        return false;
      }
      const actualNum = toFiniteNumber(actual);
      const valueNum = toFiniteNumber(value);
      if (actualNum !== null && valueNum !== null) {
        return actualNum <= valueNum;
      }
      return String(actual) <= String(value);
    }
    case "match": {
      const criteria = value as Record<string, unknown>;
      return Object.entries(criteria).every(([k, v]) => row[k] === v);
    }
    default:
      throw new Error(
        `Unsupported filter operator in supabase-double: ${String(op)}`,
      );
  }
}

function attachJoins(
  row: Row,
  table: string,
  selection: string,
  tables: Record<string, Row[]>,
): Row {
  let copy: Row = { ...row };
  if (
    selection &&
    !selection.includes("*") &&
    !selection.includes("(")
  ) {
    const columns = selection
      .split(",")
      .map((col) => col.trim())
      .filter(Boolean);
    copy = Object.fromEntries(columns.map((col) => [col, row[col]]));
  }
  if (selection.includes("booking_services")) {
    copy.booking_services = (tables.booking_services ?? []).filter(
      (svc) => svc.booking_id === row.id,
    );
  }
  if (selection.includes("bookings!inner") || /\bbookings\s*\(/.test(selection)) {
    const parent = (tables.bookings ?? []).find((b) => b.id === row.booking_id);
    copy.bookings = parent ?? null;
  }
  if (table === "doctor_branches" && /\bbranches\s*\(/.test(selection)) {
    const branch = (tables.branches ?? []).find((b) => b.id === row.branch_id);
    copy.branches = branch ?? null;
  }
  if (table === "branches" && /\bdoctor_branches\s*\(/.test(selection)) {
    copy.doctor_branches = (tables.doctor_branches ?? []).filter(
      (assignment) => assignment.branch_id === row.id,
    );
  }
  if (table === "doctor_branches" && /\bdoctors\s*\(/.test(selection)) {
    const doctor = (tables.doctors ?? []).find((d) => d.id === row.doctor_id);
    copy.doctors = doctor ?? null;
  }
  if (table === "doctors" && /\bdoctor_branches\s*\(/.test(selection)) {
    copy.doctor_branches = (tables.doctor_branches ?? [])
      .filter((assignment) => assignment.doctor_id === row.id)
      .map((assignment) => ({
        ...assignment,
        ...( /\bbranches\s*\(/.test(selection)
          ? {
              branches:
                (tables.branches ?? []).find(
                  (b) => b.id === assignment.branch_id,
                ) ?? null,
            }
          : {}),
      }));
  }
  return copy;
}

export function createInMemorySupabase(
  initialTables: Record<string, Row[]> = {},
  options: DoubleOptions = {},
) {
  const tables: Record<string, Row[]> = Object.fromEntries(
    Object.entries(initialTables).map(([k, v]) => [k, v.map((r) => ({ ...r }))]),
  );
  const calls: QueryCall[] = [];

  const client = {
    from(table: string) {
      const call: QueryCall = { table, operation: "select", filters: [] };
      calls.push(call);

      const execute = (singleMode: SingleMode): QueryResult => {
        const keyErr = options.errors?.[`${table}:${call.operation}`];
        const cbErr = options.errorForCall?.(call);
        const rawErr = cbErr ?? keyErr;
        if (rawErr) {
          return { data: null, count: null, error: normalizeError(rawErr) };
        }

        const tableRows = (tables[table] ??= []);

        if (call.operation === "insert") {
          const toInsert = Array.isArray(call.insert)
            ? call.insert
            : call.insert
              ? [call.insert]
              : [];
          const inserted = toInsert.map((item) => ({
            id: randomUUID(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...item,
          }));
          tableRows.push(...inserted);
          const resultRows = call.selected
            ? inserted.map((r) => attachJoins(r, table, call.selected!, tables))
            : inserted;
          return finalizeRows(resultRows, singleMode);
        }

        if (call.operation === "upsert") {
          const toUpsert = Array.isArray(call.upsert)
            ? call.upsert
            : call.upsert
              ? [call.upsert]
              : [];
          const conflictCols = (call.upsertOptions?.onConflict ?? "id")
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean);
          const upserted: Row[] = [];
          for (const item of toUpsert) {
            const existing = tableRows.find((row) =>
              conflictCols.every((col) => row[col] === item[col]),
            );
            if (existing) {
              Object.assign(existing, {
                updated_at: new Date().toISOString(),
                ...item,
              });
              upserted.push(existing);
            } else {
              const row = {
                id: randomUUID(),
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                ...item,
              };
              tableRows.push(row);
              upserted.push(row);
            }
          }
          const resultRows = call.selected
            ? upserted.map((r) => attachJoins(r, table, call.selected!, tables))
            : upserted;
          return finalizeRows(resultRows, singleMode);
        }

        let matched = tableRows.filter((row) =>
          call.filters.every((filter) => matchesFilter(row, filter, tables)),
        );

        if (call.selected?.includes("bookings!inner")) {
          matched = matched.filter((row) =>
            (tables.bookings ?? []).some((b) => b.id === row.booking_id),
          );
        }

        if (call.operation === "update") {
          if (options.returnNoUpdatedRow) {
            matched = [];
          } else if (call.update) {
            matched.forEach((row) => Object.assign(row, call.update));
          }
        } else if (call.operation === "delete") {
          const matchedSet = new Set(matched);
          tables[table] = tableRows.filter((row) => !matchedSet.has(row));
        }

        const orders = call.orders?.length
          ? call.orders
          : call.order
            ? [call.order]
            : [];
        if (orders.length > 0) {
          matched = [...matched].sort((a, b) => {
            for (const { column, ascending } of orders) {
              const cmp = String(a[column] ?? "").localeCompare(
                String(b[column] ?? ""),
              );
              if (cmp !== 0) return ascending ? cmp : -cmp;
            }
            return 0;
          });
        }

        // `count: "exact"` counts every matching row, before limit/range.
        const exactCount =
          call.selectOptions?.count === "exact" ? matched.length : undefined;

        if (call.range) {
          matched = matched.slice(call.range[0], call.range[1] + 1);
        }

        if (typeof call.limit === "number") {
          matched = matched.slice(0, call.limit);
        }

        if (call.selectOptions?.head) {
          return { data: null, count: exactCount ?? matched.length, error: null };
        }

        const resultRows = call.selected
          ? matched.map((r) => attachJoins(r, table, call.selected!, tables))
          : matched;

        return finalizeRows(resultRows, singleMode, exactCount);
      };

      const builder = {
        select(
          value: string,
          selectOptions?: { count?: "exact"; head?: boolean },
        ) {
          call.selected = value;
          call.selectOptions = selectOptions;
          return builder;
        },
        insert(value: Row | Row[]) {
          call.operation = "insert";
          call.insert = value;
          return builder;
        },
        upsert(value: Row | Row[], upsertOptions?: { onConflict?: string }) {
          call.operation = "upsert";
          call.upsert = value;
          call.upsertOptions = upsertOptions;
          return builder;
        },
        update(value: Row) {
          call.operation = "update";
          call.update = value;
          return builder;
        },
        delete() {
          call.operation = "delete";
          return builder;
        },
        eq(column: string, value: unknown) {
          call.filters.push(["eq", column, value]);
          return builder;
        },
        neq(column: string, value: unknown) {
          call.filters.push(["neq", column, value]);
          return builder;
        },
        is(column: string, value: unknown) {
          call.filters.push(["is", column, value]);
          return builder;
        },
        in(column: string, value: unknown[]) {
          call.filters.push(["in", column, value]);
          return builder;
        },
        not(column: string, operator: string, value: unknown) {
          call.filters.push(["not", column, operator, value]);
          return builder;
        },
        ilike(column: string, value: string) {
          call.filters.push(["ilike", column, value]);
          return builder;
        },
        gte(column: string, value: unknown) {
          call.filters.push(["gte", column, value]);
          return builder;
        },
        lte(column: string, value: unknown) {
          call.filters.push(["lte", column, value]);
          return builder;
        },
        gt(column: string, value: unknown) {
          call.filters.push(["gt", column, value]);
          return builder;
        },
        lt(column: string, value: unknown) {
          call.filters.push(["lt", column, value]);
          return builder;
        },
        match(criteria: Record<string, unknown>) {
          call.filters.push(["match", "*", criteria]);
          return builder;
        },
        order(column: string, opts?: { ascending?: boolean }) {
          const entry = { column, ascending: opts?.ascending ?? true };
          call.order = entry;
          (call.orders ??= []).push(entry);
          return builder;
        },
        limit(count: number) {
          call.limit = count;
          return builder;
        },
        range(from: number, to: number) {
          call.range = [from, to];
          return builder;
        },
        maybeSingle() {
          return Promise.resolve(execute("maybeSingle"));
        },
        single() {
          return Promise.resolve(execute("single"));
        },
        then(
          resolve: (value: QueryResult) => unknown,
          reject: (reason: unknown) => unknown,
        ) {
          return Promise.resolve(execute(false)).then(resolve, reject);
        },
      };

      return builder;
    },
  };

  return { client, calls, tables };
}

export function installInMemorySupabase(
  initialTables: Record<string, Row[]> = {},
  options: DoubleOptions = {},
) {
  const db = createInMemorySupabase(initialTables, options);
  vi.mocked(createSupabaseAdmin).mockReturnValue(db.client as never);
  return db;
}
