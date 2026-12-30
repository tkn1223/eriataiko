import { redirect } from 'next/navigation';
import { findCurrentCompetition } from '@/db/competition';
import { homePath } from '@/domain/release';
import { getSession } from '@/server/session';

export const dynamic = 'force-dynamic';

/**
 * トップページは、いま見せている画面に飛ばすだけ（行き先は `homePath` が決める）。
 *
 * こうしておくと、どの画面も URL を持ち、
 * `src/ui/<画面名>/` と 1 対 1 で対応する（例外を覚えなくて済む）。
 */
export default async function RootPage() {
  const session = await getSession();

  let release = null;
  try {
    release = (await findCurrentCompetition())?.release ?? null;
  } catch {
    // つながらないことは、飛んだ先の画面が日本語で知らせる
    release = null;
  }

  redirect(homePath(release, session !== null));
}
