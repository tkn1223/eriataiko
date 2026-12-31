import { pageMetadata } from '@/config/page-meta';
import { findMyPageData } from '@/db/me';
import { loadMockViewer } from '@/server/mock-page';
import { ConnectionErrorBlock } from '@/ui/components/connection-error-block';
import { ErrorBlock } from '@/ui/components/error-block';
import { MyPage } from '@/ui/me/my-page';
import { buildMyPageView, type MyPageView } from '@/usecases/build-my-page-view';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('me');

/** 試し用のマイページ。誰として見るかは、画面の上の「いまの自分」欄で選ぶ。 */
export default async function Page() {
  const { competition, session } = await loadMockViewer();
  if (!competition) return null;

  if (session?.role !== 'player') {
    return (
      <p className="px-4 py-8 text-center text-[15px] font-bold">
        上の「いまの自分」で名前を選んでください
      </p>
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
      showAccountActions={false}
    />
  );
}
