import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SignJWT } from 'jose';
import { cookieJar } from '../../../../../tests/helpers/cookie-jar';

vi.mock('next/headers', async () => {
  const { fakeCookies } = await import('../../../../../tests/helpers/cookie-jar');
  return { cookies: fakeCookies };
});

/**
 * **手元の DB の「いまの大会」は書き換えない**（ほかのテストと共有している）ので、
 * 表の読み書きは差し替える。表の側の決まりは tests/schema.test.ts で確かめる。
 */
const db = vi.hoisted(() => ({
  current: null as Record<string, unknown> | null,
  updates: [] as { values: unknown; id: string }[],
  logs: [] as Record<string, unknown>[],
  updateError: null as { code: string } | null,
}));
vi.mock('@/db/admin', () => ({
  getSupabaseAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          limit: () => ({ maybeSingle: async () => ({ data: db.current, error: null }) }),
        }),
      }),
      update: (values: unknown) => ({
        eq: async (_column: string, id: string) => {
          if (!db.updateError) db.updates.push({ values, id });
          return { error: db.updateError };
        },
      }),
      insert: async (row: Record<string, unknown>) => {
        if (table === 'write_logs') db.logs.push(row);
        return { error: null };
      },
    }),
  }),
}));

import { PUT } from '@/app/api/admin/releases/route';
import { createAdminSession } from '@/server/admin-session';
import { createSession } from '@/server/session';

const put = (body: unknown) =>
  PUT(
    new Request('http://localhost/api/admin/releases', {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  );

const current = (flags: Record<string, boolean> = {}) => ({
  id: 'c1',
  participants_released: false,
  draw_released: false,
  entry_released: false,
  standings_released: false,
  ...flags,
});

beforeEach(() => {
  cookieJar.clear();
  db.current = current();
  db.updates = [];
  db.logs = [];
  db.updateError = null;
});

describe('PUT /api/admin/releases', () => {
  test('ログインせずに叩くと 401', async () => {
    expect((await put({ target: 'participants', released: true })).status).toBe(401);
    expect(db.updates).toEqual([]);
  });

  test('選手の Cookie だけでも 401（管理者の名前に付け替えても同じ）', async () => {
    await createSession({ role: 'player', playerId: 'p1', playerName: 'さとう', playerNumber: 1 });
    expect((await put({ target: 'participants', released: true })).status).toBe(401);

    cookieJar.set('eriataiko_admin', cookieJar.get('eriataiko_session')!);
    expect((await put({ target: 'participants', released: true })).status).toBe(401);

    const forged = await new SignJWT({ role: 'admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('another-secret-another-secret-32ch'));
    cookieJar.set('eriataiko_admin', { value: forged });
    expect((await put({ target: 'participants', released: true })).status).toBe(401);
    expect(db.updates).toEqual([]);
  });

  test('公開・公開前に戻すたびに、書き込みの記録が「管理者」の名前で 1 行残る', async () => {
    await createAdminSession();
    expect((await put({ target: 'participants', released: true })).status).toBe(200);
    db.current = current({ participants_released: true });
    expect((await put({ target: 'participants', released: false })).status).toBe(200);

    expect(db.updates).toEqual([
      { values: { participants_released: true }, id: 'c1' },
      { values: { participants_released: false }, id: 'c1' },
    ]);
    expect(db.logs).toHaveLength(2);
    expect(db.logs[0]).toMatchObject({
      player_id: null,
      player_name: '管理者',
      action: 'release.publish',
    });
    expect(db.logs[1]).toMatchObject({ action: 'release.unpublish' });
  });

  test('「組み合わせ」が公開前のまま「当日の入場」を公開しようとすると、日本語の理由で断る', async () => {
    await createAdminSession();
    const response = await put({ target: 'entry', released: true });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain('組み合わせ');
    expect(db.updates).toEqual([]);
    expect(db.logs).toEqual([]);
  });

  test('同時に押されて表の側の決まりに引っかかったときも、日本語の理由（409）', async () => {
    await createAdminSession();
    db.current = current({ draw_released: true });
    db.updateError = { code: '23514' };
    const response = await put({ target: 'entry', released: true });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain('組み合わせ');
    expect(db.logs).toEqual([]);
  });

  test('「順位」は standings_released を書き換え、記録が残る', async () => {
    await createAdminSession();
    db.current = current({ draw_released: true });
    expect((await put({ target: 'standings', released: true })).status).toBe(200);
    expect(db.updates).toEqual([{ values: { standings_released: true }, id: 'c1' }]);
    expect(db.logs[0]).toMatchObject({ action: 'release.publish' });
  });

  test('組み合わせが公開前だと「順位」は公開できない（409）', async () => {
    await createAdminSession();
    const response = await put({ target: 'standings', released: true });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain('組み合わせ');
    expect(db.updates).toEqual([]);
  });

  test('入力がおかしいと 400、いまの大会が無いと 404', async () => {
    await createAdminSession();
    expect((await put({ target: 'name', released: true })).status).toBe(400);
    db.current = null;
    expect((await put({ target: 'draw', released: true })).status).toBe(404);
  });
});
