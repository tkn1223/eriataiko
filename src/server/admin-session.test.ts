import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cookieJar } from '../../tests/helpers/cookie-jar';

vi.mock('next/headers', async () => {
  const { fakeCookies } = await import('../../tests/helpers/cookie-jar');
  return { cookies: fakeCookies };
});

const env = vi.hoisted(() => ({
  ADMIN_PASSCODE: 'がんばれ2027',
  SESSION_SECRET: 'test-only-session-secret-do-not-use-in-production',
}));
vi.mock('@/config/env.server', () => ({ serverEnv: () => env }));

import {
  createAdminSession,
  destroyAdminSession,
  isAdmin,
  isAdminLoginReady,
  verifyAdminPasscode,
} from '@/server/admin-session';
import { createSession, destroySession, getSession } from '@/server/session';

/**
 * **わざと日本語（濁点あり）にしている。** 濁点は「が」1 文字で持つ形と「か」＋濁点の
 * 2 文字で持つ形があり、端末や入力方法でどちらが届くか変わる。
 */
const PASSCODE = 'がんばれ2027';
const ADMIN_COOKIE = 'eriataiko_admin';
const PLAYER_COOKIE = 'eriataiko_session';
const player = {
  role: 'player' as const,
  playerId: '00000000-0000-4000-8000-000000000001',
  playerName: 'さとう',
  playerNumber: 1,
};

beforeEach(() => {
  cookieJar.clear();
  env.ADMIN_PASSCODE = PASSCODE;
});

describe('管理者の暗証番号', () => {
  test('正しい暗証番号は通る。前後の空白・濁点の表し方・全角半角の違いは無視する', () => {
    expect(verifyAdminPasscode(PASSCODE)).toBe(true);
    expect(verifyAdminPasscode(`  ${PASSCODE}  `)).toBe(true);
    expect(PASSCODE.normalize('NFD')).not.toBe(PASSCODE);
    expect(verifyAdminPasscode(PASSCODE.normalize('NFD'))).toBe(true);
    expect(verifyAdminPasscode('がんばれ２０２７')).toBe(true);
  });

  test('違う暗証番号・空文字は弾く', () => {
    expect(verifyAdminPasscode('ちがう暗証番号2027')).toBe(false);
    expect(verifyAdminPasscode('')).toBe(false);
  });

  test('ADMIN_PASSCODE が空のとき、空の暗証番号でもログインできない', () => {
    env.ADMIN_PASSCODE = '';
    expect(isAdminLoginReady()).toBe(false);
    expect(verifyAdminPasscode('')).toBe(false);
  });

  test('8 文字未満の設定では、同じ文字を入れても通らない', () => {
    env.ADMIN_PASSCODE = '1234567';
    expect(isAdminLoginReady()).toBe(false);
    expect(verifyAdminPasscode('1234567')).toBe(false);
    env.ADMIN_PASSCODE = '12345678';
    expect(isAdminLoginReady()).toBe(true);
  });
});

describe('管理者の Cookie', () => {
  test('ログインすると管理者になり、ログアウトで戻る。期限は 30 日', async () => {
    expect(await isAdmin()).toBe(false);
    await createAdminSession();
    expect(await isAdmin()).toBe(true);
    expect(cookieJar.get(ADMIN_COOKIE)?.options).toMatchObject({
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 30,
    });
    await destroyAdminSession();
    expect(await isAdmin()).toBe(false);
  });

  test('選手の入場とは別の Cookie。退場しても管理者は残る', async () => {
    await createAdminSession();
    await createSession(player);
    expect(await getSession()).toEqual(player);
    await destroySession();
    expect(await isAdmin()).toBe(true);
  });

  test('選手の Cookie の中身を管理者の Cookie として送っても、管理者にならない', async () => {
    await createSession(player);
    cookieJar.set(ADMIN_COOKIE, { value: cookieJar.get(PLAYER_COOKIE)!.value });
    expect(await isAdmin()).toBe(false);
  });

  test('管理者の Cookie の中身を選手の Cookie として送っても、入場したことにならない', async () => {
    await createAdminSession();
    cookieJar.set(PLAYER_COOKIE, { value: cookieJar.get(ADMIN_COOKIE)!.value });
    expect(await getSession()).toBeNull();
  });

  test('でたらめな Cookie は管理者にならない', async () => {
    cookieJar.set(ADMIN_COOKIE, { value: 'not-a-token' });
    expect(await isAdmin()).toBe(false);
  });
});
