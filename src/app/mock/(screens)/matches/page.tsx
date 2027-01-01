import { matchesLoadFailure } from '@/app/(app)/matches/load-failure';
import { pageMetadata } from '@/config/page-meta';
import { findMatchesBoardData } from '@/db/matches-board';
import { requireMockViewer } from '@/server/mock-page';
import { MatchesPage } from '@/mock/ui/matches/matches-page';
import { loadMatchesPage } from '@/mock/usecases/load-matches-page';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('matches');

/** 試し用の進行表。本物（`(app)/matches`）と同じ部品を、試し用の大会で呼ぶ。 */
export default async function Page({ searchParams }: PageProps<'/mock/matches'>) {
  const { competition, session } = await requireMockViewer();
  if (!competition) return null;

  const courtParam = (await searchParams).court;
  const initialCourt = Number(Array.isArray(courtParam) ? courtParam[0] : courtParam);

  const state = await loadMatchesPage(
    { findCurrentCompetitionId: async () => competition.id, findMatchesBoardData },
    session
  );

  if (state.kind !== 'ready') return matchesLoadFailure(state);

  return (
    <MatchesPage
      board={state.view.board}
      truncated={state.view.truncated}
      initialCourt={Number.isInteger(initialCourt) && initialCourt > 0 ? initialCourt : null}
      stageLabel={state.view.stageLabel}
      completedMatches={state.view.completedMatches}
      totalMatches={state.view.totalMatches}
      hideTeamRecord={false}
    />
  );
}
