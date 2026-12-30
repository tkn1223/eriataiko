import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cookieJar } from '../../../../tests/helpers/cookie-jar';

vi.mock('next/headers', async () => {
  const { fakeCookies } = await import('../../../../tests/helpers/cookie-jar');
  return { cookies: fakeCookies };
});

// いまの大会の公開の状態は書き換えず、読んだ結果を差し替える（ほかのテストと DB を共有している）
vi.mock('@/db/competition', () => ({ findCurrentCompetition: vi.fn() }));
vi.mock('@/db/admin', () => ({
  getSupabaseAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { players: { id: 'p1', name: 'さとう', player_number: 1 } },
              error: null,
            }),
          }),
        }),
      }),
      insert: async () => ({ error: null }),
    }),
  }),
}));

import { POST } from '@/app/api/session/route';
import { findCurrentCompetition } from '@/db/competition';
import { createAdminSession } from '@/server/admin-session';

const PLAYER = { as: 'player', playerId: '00000000-0000-4000-8000-000000000001' };
const enter = (body: unknown) =>
  POST(new Request('http://localhost/api/session', { method: 'POST', body: JSON.stringify(body) }));
const released = (entryReleased: boolean) =>
  vi.mocked(findCurrentCompetition).mockResolvedValue({
    id: 'c1',
    name: '大会',
    release: {
      participantsReleased: true,
      drawReleased: true,
      entryReleased,
      standingsReleased: false,
    },
  });

beforeEach(() => {
  cookieJar.clear();
});

describe('POST /api/session', () => {
  test.each([
    ['選手', PLAYER],
    ['観戦', { as: 'viewer' }],
  ])('当日の入場が公開前のとき、%sでも 403 と日本語の理由', async (_, body) => {
    released(false);
    const response = await enter(body);
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain('公開されていません');
    expect(cookieJar.has('eriataiko_session')).toBe(false);
  });

  test('管理者は公開前でも通る', async () => {
    released(false);
    await createAdminSession();
    expect((await enter(PLAYER)).status).toBe(200);
  });

  test('当日の入場が公開中なら、名前を選ぶだけで入場できる', async () => {
    released(true);
    expect((await enter(PLAYER)).status).toBe(200);
    expect(cookieJar.has('eriataiko_session')).toBe(true);
  });

  test('公開の状態を読めなかったときは、入場させない', async () => {
    vi.mocked(findCurrentCompetition).mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await enter(PLAYER)).status).toBe(500);
    expect(cookieJar.size).toBe(0);
    vi.restoreAllMocks();
  });
});
