import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { serverEnv } from '@/config/env.server';

/**
 * 管理者ログイン。暗証番号（`ADMIN_PASSCODE`）は管理者で共通。
 *
 * 選手の入場とは別の Cookie にしてあるので、管理者のまま選手としても入場でき、
 * 退場しても管理者は残る。署名の鍵は同じなので、**中身の role で必ず見分ける**。
 */

const COOKIE_NAME = 'eriataiko_admin';
/** 大会前の数週間、入れ直さずに使えるように 30 日。 */
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
/** 何度でも試せるので、短い暗証番号は設定されていないものとして扱う。 */
const MIN_PASSCODE_LENGTH = 8;

/**
 * 前後の空白を落とし、文字の表し方を 1 通りに揃える。
 *
 * **日本語の暗証番号のために NFKC で正規化している。** 濁点の持ち方（「が」と「か」＋濁点）も
 * 全角・半角（「２０２７」と「2027」）も、端末や入力方法でどちらが届くか変わる。
 * そろえないと、正しく入れたのに弾かれる。
 */
function normalize(value: string) {
  return value.trim().normalize('NFKC');
}

export function isAdminLoginReady() {
  return [...normalize(serverEnv().ADMIN_PASSCODE)].length >= MIN_PASSCODE_LENGTH;
}

/** 長さの差から中身が漏れないよう、ハッシュ化してから定数時間で比較する。 */
export function verifyAdminPasscode(input: string) {
  if (!isAdminLoginReady()) return false;
  const a = createHash('sha256').update(normalize(input)).digest();
  const b = createHash('sha256').update(normalize(serverEnv().ADMIN_PASSCODE)).digest();
  return timingSafeEqual(a, b);
}

function secretKey() {
  return new TextEncoder().encode(serverEnv().SESSION_SECRET);
}

export async function createAdminSession() {
  const token = await new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secretKey());

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function isAdmin(): Promise<boolean> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return false;

  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
    return payload.role === 'admin';
  } catch {
    // 期限切れ・改ざん・鍵の入れ替え
    return false;
  }
}

export async function destroyAdminSession() {
  (await cookies()).delete(COOKIE_NAME);
}
