import { pageMetadata } from '@/config/page-meta';
import { findBracketData } from '@/db/bracket';
import { requireMockViewer } from '@/server/mock-page';
import { BracketPage } from '@/mock/ui/bracket/bracket-page';
import { ConnectionErrorBlock } from '@/mock/ui/components/connection-error-block';
import { ErrorBlock } from '@/mock/ui/components/error-block';
import { loadBracketPage } from '@/mock/usecases/load-bracket-page';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('bracket');

/** 試し用の対戦表。順位は伏せない。参加者一覧は mock/ に無いので入口を出さない。 */
export default async function Page() {
  const { competition, session } = await requireMockViewer();
  if (!competition) return null;

  const state = await loadBracketPage(
    {
      findCurrentCompetition: async () => competition,
      findBracketData,
      countListedParticipants: async () => 0,
    },
    session
  );

  if (state.kind === 'connection-error') {
    return (
      <div className="px-4 py-8">
        <ConnectionErrorBlock message={state.message} />
      </div>
    );
  }
  if (state.kind === 'not-found') return null;
  if (state.kind === 'no-league') {
    return (
      <div className="px-4 py-8">
        <ErrorBlock
          heading="対戦の組み合わせはまだありません"
          message="運営の方に確認してください。"
        />
      </div>
    );
  }

  return (
    <BracketPage
      teams={state.view.teams}
      leagueCards={state.view.leagueCards}
      stages={state.view.stages}
      currentStageId={state.view.currentStageId}
      standings={state.view.standings}
      standingsStageName={state.view.standingsStageName}
      standingsAdminOnly={false}
      standingsFinal={state.view.standingsFinal}
      selfTeamNumber={state.view.selfTeamNumber ?? undefined}
      koBracket={state.view.koBracket}
      truncated={state.view.truncated}
      participantCount={null}
      showParticipantsLink={false}
    />
  );
}
