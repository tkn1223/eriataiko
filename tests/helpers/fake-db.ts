import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase の代わり。表の中身を渡すと、絞り込み（eq / in）して返し、書き込みは記録する。
 * 「どの行に手を出そうとしたか」を、データベース無しで確かめるためのもの。
 */
export type FakeTables = Record<string, Record<string, unknown>[]>;

export type FakeWrite = {
  table: string;
  op: 'delete' | 'update' | 'upsert' | 'insert';
  /** `.in('id', …)` で指した行 */
  ids: string[];
  payload?: unknown;
};

/** `matchups.stages.competition_id` のような、埋め込みの列を読む */
const valueAt = (row: unknown, path: string) =>
  path.split('.').reduce((value, key) => (value as Record<string, unknown>)?.[key], row);

export function fakeDb(tables: FakeTables) {
  const writes: FakeWrite[] = [];

  const from = (table: string) => {
    const filters: ((row: Record<string, unknown>) => boolean)[] = [];
    let write: FakeWrite | null = null;
    const rows = () => (tables[table] ?? []).filter((row) => filters.every((keep) => keep(row)));
    const startWrite = (op: FakeWrite['op'], payload?: unknown) => {
      write = { table, op, ids: [], payload };
      writes.push(write);
      return builder;
    };
    const builder = {
      select: () => builder,
      limit: () => builder,
      order: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push((row) => valueAt(row, column) === value);
        return builder;
      },
      in: (column: string, values: unknown[]) => {
        if (write && column === 'id') write.ids.push(...(values as string[]));
        filters.push((row) => values.includes(valueAt(row, column)));
        return builder;
      },
      delete: () => startWrite('delete'),
      update: (payload: unknown) => startWrite('update', payload),
      upsert: (payload: unknown) => startWrite('upsert', payload),
      insert: (payload: unknown) => startWrite('insert', payload),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (result: unknown) => unknown) => {
        const data = write ? null : rows();
        // 消した行は、あとの読み取りに出ないようにする
        if (write?.op === 'delete') {
          const gone = new Set(rows());
          tables[table] = tables[table].filter((row) => !gone.has(row));
        }
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return builder;
  };

  return { db: { from } as unknown as SupabaseClient, writes };
}
