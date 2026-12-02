import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/server/session', () => ({ getSession: vi.fn() }));

import { DELETE, POST } from '@/app/api/push-subscriptions/route';
import { getSupabaseAdminClient } from '@/db/admin';
import { getSession, type Session } from '@/server/session';
import {
  createScorerFixture,
  type ScorerFixture,
} from '../../../../tests/helpers/match-scorer-fixture';

/**
 * お知らせの宛先を保存する・やめる入口を、本物の DB とセッションの偽物で確かめる。
 * 偽物にするのは「誰が入場しているか」だけ。
 *
 * 仕様: docs/specs/2026-12-02-pwa.md
 * 実行前に `npm run db:start` が必要。
 */
const mockedGetSession = vi.mocked(getSession);
const admin = getSupabaseAdminClient();

let fixture: ScorerFixture;
const endpoints: string[] = [];

beforeAll(async () => {
  fixture = await createScorerFixture(880000 + Math.floor(Math.random() * 1000) * 10);
});
afterAll(async () => {
  if (endpoints.length > 0) {
    await admin.from('push_subscriptions').delete().in('endpoint', endpoints);
  }
  await fixture.dispose();
});
beforeEach(() => {
  mockedGetSession.mockReset();
});

function enterAs(session: Session | null) {
  mockedGetSession.mockResolvedValue(session);
}

function newEndpoint() {
  const endpoint = `https://push.example.test/${fixture.tag}-${endpoints.length}`;
  endpoints.push(endpoint);
  return endpoint;
}

function subscription(endpoint: string, keys = { p256dh: 'p256dh-key', auth: 'auth-key' }) {
  return { endpoint, keys };
}

function post(body: unknown) {
  return POST(
    new Request('http://localhost/api/push-subscriptions', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
}

function del(body: unknown) {
  return DELETE(
    new Request('http://localhost/api/push-subscriptions', {
      method: 'DELETE',
      body: JSON.stringify(body),
    })
  );
}

async function rowsOf(endpoint: string) {
  const { data } = await admin
    .from('push_subscriptions')
    .select('participant_id, p256dh, auth')
    .eq('endpoint', endpoint);
  return data ?? [];
}

describe('POST /api/push-subscriptions（宛先を保存する）', () => {
  test('未入場なら 401 で、日本語の理由を返す', async () => {
    enterAs(null);
    const res = await post(subscription(newEndpoint()));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toMatch(/入場/);
  });

  test('観戦者なら 403 で、日本語の理由を返す', async () => {
    enterAs({ role: 'viewer' });
    const endpoint = newEndpoint();
    const res = await post(subscription(endpoint));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/観戦/);
    expect(await rowsOf(endpoint)).toEqual([]);
  });

  test('参加者として登録されていない人なら 403 で、行は作らない', async () => {
    enterAs(fixture.stranger);
    const endpoint = newEndpoint();
    const res = await post(subscription(endpoint));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/登録/);
    expect(await rowsOf(endpoint)).toEqual([]);
  });

  test('壊れた中身なら 400', async () => {
    enterAs(fixture.people.minamiTaro.session);
    expect((await post('これはJSONではない')).status).toBe(400);
    expect((await post({ endpoint: 'https://push.example.test/x' })).status).toBe(400);
    expect((await post({ endpoint: 'not-a-url', keys: { p256dh: 'a', auth: 'b' } })).status).toBe(
      400
    );
  });

  test('宛先が https でない・長すぎる・鍵の形が違うなら 400 で、行は作らない', async () => {
    enterAs(fixture.people.minamiTaro.session);
    const keys = { p256dh: 'p256dh-key', auth: 'auth-key' };
    const badBodies = [
      { endpoint: 'http://push.example.test/plain-http', keys },
      { endpoint: 'javascript:alert(1)', keys },
      { endpoint: `https://push.example.test/${'a'.repeat(2048)}`, keys },
      { endpoint: newEndpoint(), keys: { p256dh: 'not base64!', auth: 'auth-key' } },
      { endpoint: newEndpoint(), keys: { p256dh: 'p256dh-key', auth: 'a'.repeat(513) } },
    ];
    // 万一できてしまっても後片付けで消えるように、片付けの一覧に入れておく
    endpoints.push(...badBodies.map((body) => body.endpoint));
    for (const body of badBodies) {
      expect((await post(body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(await rowsOf(body.endpoint)).toEqual([]);
    }
  });

  test('選手が送ると表に 1 行でき、書き込みの記録が残る', async () => {
    const person = fixture.people.minamiTaro;
    enterAs(person.session);
    const endpoint = newEndpoint();

    const res = await post(subscription(endpoint));
    expect(res.status).toBe(200);

    expect(await rowsOf(endpoint)).toEqual([
      { participant_id: person.participantId, p256dh: 'p256dh-key', auth: 'auth-key' },
    ]);
    const { data: logs } = await admin
      .from('write_logs')
      .select('action')
      .eq('player_id', person.session.playerId)
      .eq('action', 'push-subscription.save');
    expect(logs!.length).toBeGreaterThan(0);
  });

  test('同じ宛先で別の選手が送ると、行は 1 つのまま参加者が付け替わる', async () => {
    const endpoint = newEndpoint();
    enterAs(fixture.people.minamiTaro.session);
    await post(subscription(endpoint));

    enterAs(fixture.people.kitaTaro.session);
    const res = await post(subscription(endpoint, { p256dh: 'new-p256dh', auth: 'new-auth' }));
    expect(res.status).toBe(200);

    expect(await rowsOf(endpoint)).toEqual([
      {
        participant_id: fixture.people.kitaTaro.participantId,
        p256dh: 'new-p256dh',
        auth: 'new-auth',
      },
    ]);
  });

  test('1 人が別々の端末（宛先）で受け取れる', async () => {
    enterAs(fixture.people.honbu.session);
    const first = newEndpoint();
    const second = newEndpoint();
    await post(subscription(first));
    await post(subscription(second));

    expect(await rowsOf(first)).toHaveLength(1);
    expect(await rowsOf(second)).toHaveLength(1);
  });
});

describe('DELETE /api/push-subscriptions（受け取るのをやめる）', () => {
  test('未入場なら 401、観戦者なら 403', async () => {
    enterAs(null);
    expect((await del({ endpoint: newEndpoint() })).status).toBe(401);
    enterAs({ role: 'viewer' });
    expect((await del({ endpoint: newEndpoint() })).status).toBe(403);
  });

  test('壊れた中身なら 400', async () => {
    enterAs(fixture.people.minamiTaro.session);
    expect((await del({})).status).toBe(400);
  });

  test('自分の宛先の行が消え、記録が残る', async () => {
    const person = fixture.people.minamiTaro;
    enterAs(person.session);
    const endpoint = newEndpoint();
    await post(subscription(endpoint));

    const res = await del({ endpoint });
    expect(res.status).toBe(200);
    expect(await rowsOf(endpoint)).toEqual([]);

    const { data: logs } = await admin
      .from('write_logs')
      .select('action')
      .eq('player_id', person.session.playerId)
      .eq('action', 'push-subscription.delete');
    expect(logs!.length).toBeGreaterThan(0);
  });

  test('参加者として登録されていない人が押しても、エラーにならず何も消えない', async () => {
    const endpoint = newEndpoint();
    enterAs(fixture.people.minamiTaro.session);
    await post(subscription(endpoint));

    enterAs(fixture.stranger);
    expect((await del({ endpoint })).status).toBe(200);
    expect(await rowsOf(endpoint)).toHaveLength(1);
  });

  test('他人の宛先は消せない', async () => {
    const endpoint = newEndpoint();
    enterAs(fixture.people.minamiTaro.session);
    await post(subscription(endpoint));

    enterAs(fixture.people.kitaTaro.session);
    const res = await del({ endpoint });
    expect(res.status).toBe(200);

    expect(await rowsOf(endpoint)).toHaveLength(1);
  });
});
