import { pageMetadata } from '@/config/page-meta';
import { findMyPageData } from '@/db/me';
import { requireMockViewer } from '@/server/mock-page';
import { ConnectionErrorBlock } from '@/mock/ui/components/connection-error-block';
import { ErrorBlock } from '@/mock/ui/components/error-block';
import { EntryGate } from '@/mock/ui/enter/entry-gate';
import { MyPage } from '@/mock/ui/me/my-page';
import { NavbarSubtitle } from '@/mock/ui/navbar-subtitle';
import { buildMyPageView, type MyPageView } from '@/mock/usecases/build-my-page-view';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('me');

/** 試し用のマイページ。流れは本物（`(app)/me`）と同じで、お知らせの登録だけ出さない。 */
export default async function Page() {
  const { competition, options, session } = await requireMockViewer();
  if (!competition) return null;

  // 観戦者には、本物の myページと同じく名前選びを出す
  if (session?.role !== 'player') {
    return (
      <div className="mx-auto max-w-md px-4 pt-5 pb-7">
        <NavbarSubtitle>myページ · 名前を選ぶ</NavbarSubtitle>
        <EntryGate
          competitionName={competition.name}
          entrants={options.entrants}
          teams={options.teams}
          divisions={options.divisions}
          embedded
          sessionPath="/api/mock/session"
          afterEnterPath="/mock/me"
        />
      </div>
    );
  }

  let view: MyPageView | null = null;
  let connectionError: string | null = null;
  try {
    const data = await findMyPageData(session.playerId, competition.id);
    if (data) view = buildMyPageView(data);
  } catch (error) {
    connectionError = error instanceof Error ? error.message : String(error);
  }

  if (connectionError !== null) {
    return (
      <div className="px-4 py-8">
        <ConnectionErrorBlock message={connectionError} />
      </div>
    );
  }
  if (!view) {
    return (
      <div className="px-4 py-8">
        <ErrorBlock heading="大会の情報が見つかりません" message="運営の方に確認してください。" />
      </div>
    );
  }

  return (
    <MyPage
      profile={view.profile}
      record={view.record}
      remainingCount={view.remainingCount}
      matches={view.matches}
      refereeDuties={view.refereeDuties}
      showPushOptIn={false}
    />
  );
}
