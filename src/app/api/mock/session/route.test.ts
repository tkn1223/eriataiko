import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cookieJar } from '../../../../../tests/helpers/cookie-jar';
import type { FakeTables } from '../../../../../tests/helpers/fake-db';

vi.mock('next/headers', async () => {
  const { fakeCookies } = await import('../../../../../tests/helpers/cookie-jar');
  return { cookies: fakeCookies };
});

const tables = vi.hoisted(() => ({ current: {} as Record<string, Record<string, unknown>[]> }));
vi.mock('@/db/admin', async () => {
  const { fakeDb } = await import('../../../../../tests/helpers/fake-db');
  return { getSupabaseAdminClient: () => fakeDb(tables.current as FakeTables).db };
});

import { POST } from '@/app/api/mock/session/route';
import { getSession } from '@/server/session';

const MOCK_ID = '00000000-0000-4000-8000-000000009001';
const REAL_ID = '00000000-0000-4000-8000-000000000001';
const OLD_ID = '00000000-0000-4000-8000-000000000002';

const participant = (id: string, held_on: string, is_current: boolean) => ({
  player_id: id,
  players: { id, name: 'あおき', player_number: 9001 },
  competitions: { held_on, is_current },
});

const enter = (body: unknown) =>
  POST(
    new Request('http://localhost/api/mock/session', { method: 'POST', body: JSON.stringify(body) })
  );

beforeEach(() => {
  cookieJar.clear();
  tables.current = {
    participants: [
      participant(MOCK_ID, '2000-01-01', false),
      participant(REAL_ID, '2027-01-22', true),
      participant(OLD_ID, '2026-01-22', false),
    ],
  };
});

describe('POST /api/mock/session', () => {
  test('試し用の大会の参加者は、公開の状態に関係なく入れる', async () => {
    const response = await enter({ as: 'player', playerId: MOCK_ID });

    expect(response.status).toBe(200);
    expect(await getSession()).toMatchObject({ role: 'player', playerId: MOCK_ID });
  });

  test.each([
    ['いまの大会の参加者', REAL_ID],
    ['過去の大会の参加者', OLD_ID],
    ['どこにもいない人', '00000000-0000-4000-8000-000000000003'],
  ])('%sは断る', async (_, playerId) => {
    const response = await enter({ as: 'player', playerId });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toContain('見つかりません');
    expect(cookieJar.size).toBe(0);
  });

  test('観戦者を選べる', async () => {
    expect((await enter({ as: 'viewer' })).status).toBe(200);
    expect(await getSession()).toEqual({ role: 'viewer' });
  });

  test('名前が無ければ 400', async () => {
    expect((await enter({ as: 'player' })).status).toBe(400);
    expect(cookieJar.size).toBe(0);
  });
});
