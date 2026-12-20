import { vi } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type Filter = [string, string, unknown?, unknown?];
type Call = { table: string; filters: Filter[]; selected?: string; update?: Row; insert?: Row };
type Result = { data: Row | Row[] | null; error: { message: string } | null };
type Query = {
  select(value: string): Query;
  eq(key: string, value: unknown): Query;
  neq(key: string, value: unknown): Query;
  in(key: string, value: unknown[]): Query;
  not(key: string, operator: string, value: unknown): Query;
  order(key: string, options: unknown): Query;
  update(value: Row): Query;
  insert(value: Row): Query;
  result(single: boolean): Result;
  maybeSingle(): Promise<Result>;
  single(): Promise<Result>;
  then(resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown): Promise<unknown>;
};

// An in-memory query double: predicates are applied before reads and writes.
export function database(tables: Record<string, Row[]>, errors: Record<string, string> = {}) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, filters: [] };
      calls.push(call);
      const q: Query = {
        select(value: string) { call.selected = value; return q; },
        eq(key, value) { call.filters.push(["eq", key, value]); return q; },
        neq(key, value) { call.filters.push(["neq", key, value]); return q; },
        in(key, value) { call.filters.push(["in", key, value]); return q; },
        not(key, operator, value) { call.filters.push(["not", key, operator, value]); return q; },
        order(key, options) { call.filters.push(["order", key, options]); return q; },
        update(value: Row) { call.update = value; return q; },
        insert(value: Row) { call.insert = value; return q; },
        result(single: boolean) {
          const error = errors[`${table}:${call.update ? "update" : call.insert ? "insert" : "select"}`];
          if (error) return { data: null, error: { message: error } };
          let rows = (tables[table] ?? []).filter((row) => call.filters.every(([op, key, value, extra]) => {
            if (op === "eq") return row[key] === value;
            if (op === "neq") return row[key] !== value;
            if (op === "in") return Array.isArray(value) && value.includes(row[key]);
            if (op === "not" && value === "in" && typeof extra === "string") return !extra.replace(/[()"]/g, "").split(",").includes(String(row[key]));
            return true;
          }));
          if (call.update) rows.forEach((row) => Object.assign(row, call.update));
          if (call.insert) {
            const row = { ...call.insert, id: "123e4567-e89b-12d3-a456-426614174999" };
            (tables[table] ??= []).push(row);
            rows = [row];
          }
          if (call.selected) {
            const fields = call.selected.split(",").map((field) => field.trim());
            rows = rows.map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])));
          }
          return { data: single ? rows[0] ?? null : rows, error: null };
        },
        maybeSingle() { return Promise.resolve(q.result(true)); },
        single() { return Promise.resolve(q.result(true)); },
        then(resolve, reject) { return Promise.resolve(q.result(false)).then(resolve, reject); },
      };
      return q;
    },
  };
  vi.mocked(createSupabaseAdmin).mockReturnValue(client as never);
  return { calls, tables };
}
