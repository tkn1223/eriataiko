import { expect, test, vi } from 'vitest';
import { fakeDb, type FakeTables } from '../../tests/helpers/fake-db';

const tables = vi.hoisted(() => ({ current: {} as Record<string, Record<string, unknown>[]> }));
vi.mock('@/db/server', () => ({
  createSupabaseServerClient: () => fakeDb(tables.current as FakeTables).db,
}));

import { findMockCompetition } from '@/db/competition';

/**
 * mock/ の画面は公開の設定を見ない。ここが本物の大会を返すと、公開前の組み合わせが誰にでも見える。
 * 仕様: docs/specs/2026-12-31-mock-competition.md（データベースは触らない）
 */
const mock = { id: 'mock', name: '試し用の大会', held_on: '2000-01-01', is_current: false };
const real = { id: 'real', name: '本物の大会', held_on: '2027-01-22', is_current: true };

test('開催日 2000-01-01 の大会だけを返す', async () => {
  tables.current = { competitions: [real, mock] };
  expect(await findMockCompetition()).toMatchObject({ id: 'mock' });
});

test.each([
  ['試し用の大会がまだ無い', [real]],
  ['開催日が 2000-01-01 でも「いまの大会」', [{ ...mock, is_current: true }]],
])('%sなら null', async (_, competitions) => {
  tables.current = { competitions };
  expect(await findMockCompetition()).toBeNull();
});
