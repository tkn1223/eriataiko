import 'server-only';

import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { serverEnv } from '@/config/env.server';

/**
 * 「入場」セッション。
 *
 * ID / パスワードは使わない。一覧から自分を選ぶと、署名付き httpOnly Cookie が発行される。
 * 暗証番号を入れるのは管理者だけ（`src/server/admin-session.ts`）。
 * この Cookie はサーバーの秘密鍵で署名されているので、
 * ブラウザ側で中身を書き換えて別人になりすますことはできない。
 */

const COOKIE_NAME = 'eriataiko_session';
/** 大会は 1 日運用。翌朝の設営から夜の片付けまでを想定して 16 時間。 */
const MAX_AGE_SECONDS = 60 * 60 * 16;

/**
 * 名前を選んで入場した人。
 *
 * **この人は全員 得点を入力できる。** 入力できないのは観戦者だけで、
 * 観戦者は participants に行を持たない（docs/specs/2026-08-29-naming-review.md）。
 */
export type PlayerSession = {
  role: 'player';
  playerId: string;
  playerName: string;
  /** 同名（「たろう」が複数いる）を画面で見分けるための番号 */
  playerNumber: number;
};

/**
 * 観戦者。見るだけの人。
 *
 * 誰かは名乗らないので、書き込みは一切できない（requirePlayer が弾く）。
 */
export type ViewerSession = { role: 'viewer' };

export type Session = PlayerSession | ViewerSession;

function secretKey() {
  return new TextEncoder().encode(serverEnv().SESSION_SECRET);
}

export async function createSession(session: Session) {
  const claims =
    session.role === 'viewer'
      ? { role: 'viewer' as const }
      : {
          role: 'player' as const,
          name: session.playerName,
          number: session.playerNumber,
        };

  let builder = new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`);

  // 観戦者は誰でもないので sub を入れない
  if (session.role === 'player') builder = builder.setSubject(session.playerId);

  const token = await builder.sign(secretKey());

  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: ['HS256'],
    });

    if (payload.role === 'viewer') return { role: 'viewer' };
    // 管理者の Cookie も同じ鍵で署名している。選手の Cookie として送られても通さない
    if (payload.role !== undefined && payload.role !== 'player') return null;

    // role が入っていない古い Cookie も、中身がそろっていれば人として通す。
    // 観戦者を足す前に入場した端末を、当日いきなり締め出さないため。
    if (!payload.sub || typeof payload.name !== 'string') return null;
    if (typeof payload.number !== 'number') return null;
    return {
      role: 'player',
      playerId: payload.sub,
      playerName: payload.name,
      playerNumber: payload.number,
    };
  } catch {
    // 期限切れ・改ざん・鍵の入れ替え
    return null;
  }
}

export async function destroySession() {
  (await cookies()).delete(COOKIE_NAME);
}
