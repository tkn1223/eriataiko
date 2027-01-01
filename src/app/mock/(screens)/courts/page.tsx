import { pageMetadata } from '@/config/page-meta';
import { findCourtsData } from '@/db/courts';
import { requireMockViewer } from '@/server/mock-page';
import { ConnectionErrorBlock } from '@/mock/ui/components/connection-error-block';
import { CourtsPage } from '@/mock/ui/courts/courts-page';
import { loadCourtsPage } from '@/mock/usecases/load-courts-page';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('courts');

/** 試し用の試合速報。本物（`(app)/courts`）と同じ部品を、試し用の大会で呼ぶ。 */
export default async function Page() {
  const { competition, session } = await requireMockViewer();
  // 試し用の大会が無いときの案内は、外枠が出す
  if (!competition) return null;

  const state = await loadCourtsPage(
    { findCurrentCompetitionId: async () => competition.id, findCourtsData },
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

  return (
    <CourtsPage
      board={state.view.board}
      stageLabel={state.view.stageLabel}
      completedMatches={state.view.completedMatches}
      totalMatches={state.view.totalMatches}
      canInput={state.canInput}
      emptyReason={state.view.emptyReason}
      truncated={state.view.truncated}
      myParticipantId={state.view.myParticipantId}
      scorerLabels={state.view.scorerLabels}
    />
  );
}
