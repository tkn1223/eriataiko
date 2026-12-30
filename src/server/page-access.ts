import 'server-only';

import { redirect } from 'next/navigation';
import { findCurrentCompetition } from '@/db/competition';
import { decideAccess, type ReleaseState, type Screen } from '@/domain/release';
import { isAdmin } from '@/server/admin-session';
import { getSession, type Session } from '@/server/session';

export type PageAccess =
  | {
      kind: 'open';
      /** 大会が無いときは null（ページが今までどおりの案内を出す）。 */
      release: ReleaseState | null;
      isAdmin: boolean;
      session: Session | null;
    }
  | { kind: 'closed'; participantsReleased: boolean }
  | { kind: 'connection-error'; message: string };

/**
 * その画面を見せてよいかを確かめる。**各ページで、データを読む前に呼ぶ。**
 *
 * 外枠（layout.tsx）に任せない。外枠は画面を移っても描き直されないうえ、
 * 外枠が隠してもページの中身は端末に届いてしまう。
 * 当日の入場が公開中で未入場なら、ここで `/enter` へ送る。
 */
export async function checkPageAccess(screen: Screen): Promise<PageAccess> {
  const [session, admin] = await Promise.all([getSession(), isAdmin()]);

  let competition;
  try {
    competition = await findCurrentCompetition();
  } catch (error) {
    // 公開の状態が分からないときは、公開しない
    return {
      kind: 'connection-error',
      message: error instanceof Error ? error.message : String(error),
    };
  }

  if (!competition) {
    if (!session && !admin) redirect('/enter');
    return { kind: 'open', release: null, isAdmin: admin, session };
  }

  const { release } = competition;
  const access = decideAccess(screen, release, { isAdmin: admin, hasSession: session !== null });
  if (access === 'need-enter') redirect('/enter');
  if (access === 'closed') {
    return { kind: 'closed', participantsReleased: release.participantsReleased };
  }
  return { kind: 'open', release, isAdmin: admin, session };
}
