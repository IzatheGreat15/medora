import { vi } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

export type QueryResult = {
  data?: unknown;
  error?: { message: string } | null;
};

type QueryCall = {
  table: string;
  filters: Array<[string, ...unknown[]]>;
  selected?: string;
  inserted?: unknown;
};

type QueryBuilder = {
  select(value: string): QueryBuilder;
  eq(...args: unknown[]): QueryBuilder;
  in(...args: unknown[]): QueryBuilder;
  not(...args: unknown[]): QueryBuilder;
  order(...args: unknown[]): QueryBuilder;
  insert(value: unknown): QueryBuilder;
  maybeSingle(): Promise<QueryResult>;
  single(): Promise<QueryResult>;
  then(resolve: (value: QueryResult) => unknown, reject: (reason: unknown) => unknown): Promise<unknown>;
};

export function createSupabaseDouble(
  results: Record<string, QueryResult[]>,
) {
  const calls: QueryCall[] = [];
  const queues = Object.fromEntries(
    Object.entries(results).map(([table, values]) => [table, [...values]]),
  ) as Record<string, QueryResult[]>;

  const client = {
    from(table: string) {
      const call: QueryCall = { table, filters: [] };
      calls.push(call);
      const result = queues[table]?.shift() ?? { data: [] };
      const builder: QueryBuilder = {
        select(value: string) {
          call.selected = value;
          return builder;
        },
        eq(...args: unknown[]) {
          call.filters.push(["eq", ...args]);
          return builder;
        },
        in(...args: unknown[]) {
          call.filters.push(["in", ...args]);
          return builder;
        },
        not(...args: unknown[]) {
          call.filters.push(["not", ...args]);
          return builder;
        },
        order(...args: unknown[]) {
          call.filters.push(["order", ...args]);
          return builder;
        },
        insert(value: unknown) {
          call.inserted = value;
          return builder;
        },
        maybeSingle() {
          return Promise.resolve(result);
        },
        single() {
          return Promise.resolve(result);
        },
        then(resolve: (value: QueryResult) => unknown, reject: (reason: unknown) => unknown) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return builder;
    },
  };

  return { client, calls };
}

export function installSupabaseDouble(results: Record<string, QueryResult[]>) {
  const db = createSupabaseDouble(results);
  const mockedCreate = vi.mocked(createSupabaseAdmin);
  mockedCreate.mockReturnValue(db.client as never);
  return { ...db, createSupabaseAdmin: mockedCreate };
}
