import 'server-only';

import { redirect } from 'next/navigation';
import { cache } from 'react';
import { findMockCompetition } from '@/db/competition';
import { findEntryOptions } from '@/db/entry-options';
import { getSession, type Session } from '@/server/session';

/**
 * mock/ の画面が「どの大会を、誰として見るか」。外枠と各ページが同じものを使う
 * （1 回のリクエストの中で読むのは 1 回だけ）。
 *
 * **`checkPageAccess` は呼ばない。** 試し用の画面は、公開の設定に関係なく
 * URL を知っていれば誰でも開ける（2026-12-31 の決定）。読むのは試し用の大会だけなので、
 * 公開前の本物の中身は出ない。
 */
export const loadMockViewer = cache(async () => {
  const competition = await findMockCompetition();
  if (!competition) return { competition: null, options: null, session: null, me: null };

  const [options, cookieSession] = await Promise.all([findEntryOptions(competition), getSession()]);

  // 本物の選手として入っている端末は「まだ選んでいない」扱いにする。
  // そのまま選手扱いにすると、点のボタンが出るのに押すと断られる
  const me =
    cookieSession?.role === 'player'
      ? (options.entrants.find((entrant) => entrant.playerId === cookieSession.playerId) ?? null)
      : null;
  const session: Session | null = me || cookieSession?.role === 'viewer' ? cookieSession : null;

  return { competition, options, session, me };
});

/**
 * mock/ の各画面が先頭で呼ぶ。まだ誰としても入っていなければ、本物と同じく入場画面へ送る。
 * 試し用の大会が無いときは送らない（外枠が案内を出す）。
 */
export async function requireMockViewer() {
  const viewer = await loadMockViewer();
  if (viewer.competition && !viewer.session) redirect('/mock/enter');
  return viewer;
}
