import { vi } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type QueryCall = {
  table: string;
  filters: Array<[string, string, unknown]>;
  selection?: string;
  update?: Row;
};

type DatabaseOptions = {
  errorForCall?: (call: QueryCall) => string | undefined;
  returnNoUpdatedRow?: boolean;
};

type QueryResult = { data: Row | null; error: { message: string } | null };
type QueryBuilder = {
  select(selection: string): QueryBuilder;
  eq(column: string, value: unknown): QueryBuilder;
  update(values: Row): QueryBuilder;
  execute(): QueryResult;
  maybeSingle(): Promise<QueryResult>;
  single(): Promise<QueryResult>;
};

export function mockDatabase(
  tables: Record<string, Row[]>,
  options: DatabaseOptions = {},
) {
  const calls: QueryCall[] = [];

  const client = {
    from(table: string) {
      const call: QueryCall = { table, filters: [] };
      calls.push(call);

      const query: QueryBuilder = {
        select(selection: string) {
          call.selection = selection;
          return query;
        },
        eq(column: string, value: unknown) {
          call.filters.push(["eq", column, value]);
          return query;
        },
        update(values: Row) {
          call.update = values;
          return query;
        },
        execute() {
          const error = options.errorForCall?.(call);
          if (error) return { data: null, error: { message: error } };

          let rows = (tables[table] ?? []).filter((row) =>
            call.filters.every(([operator, column, value]) => {
              return operator !== "eq" || row[column] === value;
            }),
          );

          if (call.update && !options.returnNoUpdatedRow) {
            rows.forEach((row) => Object.assign(row, call.update));
          } else if (call.update && options.returnNoUpdatedRow) {
            rows = [];
          }

          if (call.selection) {
            const columns = call.selection
              .split(",")
              .map((column) => column.trim())
              .filter(Boolean);
            rows = rows.map((row) =>
              Object.fromEntries(columns.map((column) => [column, row[column]])),
            );
          }

          return { data: rows[0] ?? null, error: null };
        },
        maybeSingle() {
          return Promise.resolve(query.execute());
        },
        single() {
          return Promise.resolve(query.execute());
        },
      };

      return query;
    },
  };

  vi.mocked(createSupabaseAdmin).mockReturnValue(client as never);
  return { calls, tables };
}
