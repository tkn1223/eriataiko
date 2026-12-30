import { blockedScreen } from '@/app/(app)/blocked';
import { findCurrentCompetition } from '@/db/competition';
import { findParticipantsData } from '@/db/participants';
import { showsBackToBracket } from '@/domain/release';
import { checkPageAccess } from '@/server/page-access';
import { AdminLogin } from '@/ui/admin/admin-login';
import { ErrorBlock } from '@/ui/components/error-block';
import { ConnectionErrorBlock } from '@/ui/components/connection-error-block';
import { BackToBracket } from '@/ui/participants/back-to-bracket';
import { ParticipantsPage } from '@/ui/participants/participants-page';
import { loadParticipantsPage } from '@/usecases/load-participants-page';
import { pageMetadata } from '@/config/page-meta';

// 開くたびにいまの名簿を読む（対戦表と同じ）
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('participants');

/**
 * 「参加者一覧」画面。対戦表の一番上（当日の入場を公開するまではメニュー）から開く。
 * 読むのは開いたときの 1 回だけ。どの画面を出すかは `loadParticipantsPage` が決める。
 *
 * 仕様: docs/specs/2026-12-30-staged-publish.md
 */
export default async function Page() {
  const access = await checkPageAccess('participants');
  if (access.kind === 'connection-error') return blockedScreen('participants', access);
  if (access.kind === 'closed') {
    return (
      <>
        {blockedScreen('participants', access)}
        <AdminLogin />
      </>
    );
  }

  const showBack = access.release ? showsBackToBracket(access.release, access.isAdmin) : true;
  const state = await loadParticipantsPage({ findCurrentCompetition, findParticipantsData });

  if (state.kind === 'ready') {
    return (
      <>
        <ParticipantsPage view={state.view} showBackToBracket={showBack} />
        {!access.isAdmin && <AdminLogin />}
      </>
    );
  }

  return (
    <div className="bg-paper min-h-dvh px-4 py-2">
      {showBack && <BackToBracket />}
      {state.kind === 'connection-error' ? (
        <ConnectionErrorBlock message={state.message} />
      ) : (
        <ErrorBlock heading="大会の情報が見つかりません" message="運営の方に確認してください。" />
      )}
    </div>
  );
}
