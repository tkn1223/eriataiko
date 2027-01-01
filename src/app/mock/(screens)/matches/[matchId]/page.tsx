import { matchesLoadFailure } from '@/app/(app)/matches/load-failure';
import { pageMetadata } from '@/config/page-meta';
import { findMatchesBoardData } from '@/db/matches-board';
import { requireMockViewer } from '@/server/mock-page';
import { MatchDetail } from '@/mock/ui/matches/match-detail';
import { loadMatchesPage } from '@/mock/usecases/load-matches-page';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('match');

/**
 * 試し用の、試合の詳しい画面。訂正の画面は mock/ に無いので、訂正のボタンは出さない。
 * 一覧に無い id は `MatchDetail` が「見つかりませんでした」を出す（`notFound()` だと
 * 案内のリンクが mock/ の外へ出るため）。
 */
export default async function Page({ params }: PageProps<'/mock/matches/[matchId]'>) {
  const { competition, session } = await requireMockViewer();
  if (!competition) return null;

  const { matchId } = await params;
  const state = await loadMatchesPage(
    { findCurrentCompetitionId: async () => competition.id, findMatchesBoardData },
    session
  );

  if (state.kind !== 'ready') return matchesLoadFailure(state);

  return (
    <MatchDetail
      board={state.view.board}
      matchId={matchId}
      scorerNames={state.view.scorerNames}
      canCorrect={false}
      showCourtsLink
      corrected={null}
      stageLabel={state.view.stageLabel}
      completedMatches={state.view.completedMatches}
      totalMatches={state.view.totalMatches}
    />
  );
}
