import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cookieJar } from '../../../../../tests/helpers/cookie-jar';

vi.mock('next/headers', async () => {
  const { fakeCookies } = await import('../../../../../tests/helpers/cookie-jar');
  return { cookies: fakeCookies };
});

const env = vi.hoisted(() => ({
  ADMIN_PASSCODE: 'がんばれ2027',
  SESSION_SECRET: 'test-only-session-secret-do-not-use-in-production',
}));
vi.mock('@/config/env.server', () => ({ serverEnv: () => env }));

import { DELETE, POST } from '@/app/api/admin/session/route';

const login = (passcode: unknown) =>
  POST(
    new Request('http://localhost/api/admin/session', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    })
  );

beforeEach(() => {
  cookieJar.clear();
  env.ADMIN_PASSCODE = 'がんばれ2027';
});

describe('POST / DELETE /api/admin/session', () => {
  test('正しい暗証番号で管理者の Cookie が出て、DELETE で消える', async () => {
    expect((await login('がんばれ2027')).status).toBe(200);
    expect(cookieJar.has('eriataiko_admin')).toBe(true);
    expect((await DELETE()).status).toBe(200);
    expect(cookieJar.has('eriataiko_admin')).toBe(false);
  });

  test('違う暗証番号は 401 と日本語の理由', async () => {
    const response = await login('ちがう');
    expect(response.status).toBe(401);
    expect((await response.json()).error).toContain('暗証番号が違います');
    expect(cookieJar.size).toBe(0);
  });

  test('とても長い入力は、照合せずに 400 と日本語の理由', async () => {
    const response = await login('あ'.repeat(201));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain('長すぎます');
    expect(cookieJar.size).toBe(0);
  });

  test.each(['', '1234567'])(
    'ADMIN_PASSCODE が「%s」なら誰もログインできない（503）',
    async (set) => {
      env.ADMIN_PASSCODE = set;
      const response = await login(set);
      expect(response.status).toBe(503);
      expect((await response.json()).error).toBe('管理者ログインの準備ができていません');
      expect(cookieJar.size).toBe(0);
    }
  );
});
