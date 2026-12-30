import { AppShell } from '@/ui/app-shell';
import { TOURNAMENT_NAME } from '@/config/tournament';
import { findCurrentCompetition } from '@/db/competition';
import { MATCH_DAY_MENU, menuHrefs } from '@/domain/release';
import { isAdmin } from '@/server/admin-session';

/**
 * メニュー付き画面すべての外枠。大会名・下のメニュー・管理者の［管理］を出す。
 *
 * **ここでは画面を止めない。** 見せてよいかは各ページが `checkPageAccess` で確かめる
 * （外枠は画面を移っても描き直されないため。src/server/page-access.ts）。
 */
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const admin = await isAdmin();

  // **読めなくても落とさない。** 失敗をそのまま投げると、ヘッダーのために
  // メニュー付きの画面が全部真っ白になる。つながらないことは各ページが
  // 日本語で知らせるので、外枠は控えの文字と今までのメニューで立っていればよい
  let competition = null;
  try {
    competition = await findCurrentCompetition();
  } catch {
    competition = null;
  }

  return (
    <AppShell
      title={competition?.name ?? TOURNAMENT_NAME}
      menu={competition ? menuHrefs(competition.release, admin) : MATCH_DAY_MENU}
      isAdmin={admin}
    >
      {children}
    </AppShell>
  );
}
