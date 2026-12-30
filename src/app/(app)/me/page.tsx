import { blockedScreen } from '@/app/(app)/blocked';
import { findCurrentCompetitionId, findMyPageData } from '@/db/me';
import { ConnectionErrorBlock } from '@/ui/components/connection-error-block';
import { ErrorBlock } from '@/ui/components/error-block';
import { checkPageAccess } from '@/server/page-access';
import { buildMyPageView, type MyPageView } from '@/usecases/build-my-page-view';
import { MyPage } from '@/ui/me/my-page';
import { findEntryOptions, type EntryOptions } from '@/db/entry-options';
import { EntryGate } from '@/ui/enter/entry-gate';
import { NavbarSubtitle } from '@/ui/navbar-subtitle';
import { pageMetadata } from '@/config/page-meta';

// 入場状態（Cookie）を見るので常に動的レンダリング（src/app/enter/page.tsx と同じ）
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('me');

/**
 * 「大会が設定されていない」「その大会にあなたの登録がない」ときの選手向けの案内。
 *
 * どちらも本人には直せないうえ見分けが付かないので同じ文言にする。
 * **「Supabase につながらない」（開発者向け）とは見出しを分ける。** 当日これを見るのは選手なので、
 * `.env.local` や `npm run` の案内を出さない（PR #53 レビュー指摘4）。
 */
const NOT_FOUND_HEADING = '大会の情報が見つかりません';
const NOT_FOUND_MESSAGE = '運営の方に確認してください。';

/**
 * マイページ。読み取りは `createSupabaseServerClient()`（`src/db/me.ts` の中）。
 * 開いたときに 1 回だけ読む。自動では読み直さない
 * （得点のたびに全員が読み直すと Supabase の無料枠を使い切る）。
 */
export default async function MePage() {
  // **データを読む前に**確かめる（公開前の名前や試合を端末に送らないため）
  const access = await checkPageAccess('me');
  if (access.kind !== 'open') return blockedScreen('me', access);
  const { session } = access;

  // 観戦者（まだ名前を選んでいない人。管理者は入場していないこともある）には、入場の名前選びを myページの中に出す。
  // 選んで入ったら、そのまま自分の myページになる。
  if (!session || session.role === 'viewer') {
    return <ViewerNameChooser />;
  }

  let view: MyPageView | null = null;
  let notFound = false;
  let connectionError: string | null = null;

  // JSX は try/catch の外で作る（中で作ると、失敗しても catch に落ちない）。
  try {
    const competitionId = await findCurrentCompetitionId();
    if (!competitionId) {
      notFound = true;
    } else {
      const data = await findMyPageData(session.playerId, competitionId);
      if (!data) {
        notFound = true;
      } else {
        view = buildMyPageView({
          myParticipantId: data.myParticipantId,
          profile: data.profile,
          divisions: data.divisions,
          matches: data.matches,
          refereeDuties: data.refereeDuties,
        });
      }
    }
  } catch (error) {
    // 「大会や登録が無い」は想定内の分岐（上の notFound）で扱う。
    // ここに落ちるのは接続そのものの失敗（開発者向け）。
    connectionError = error instanceof Error ? error.message : String(error);
  }

  if (connectionError) {
    return (
      <div className="bg-paper min-h-dvh px-4 py-8">
        <ConnectionErrorBlock message={connectionError} />
      </div>
    );
  }

  if (notFound || !view) {
    return (
      <div className="bg-paper min-h-dvh px-4 py-8">
        <ErrorBlock heading={NOT_FOUND_HEADING} message={NOT_FOUND_MESSAGE} />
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
    />
  );
}

/** 観戦者向け。名前選び（`EntryGate`）を myページの外枠の中に出す。 */
async function ViewerNameChooser() {
  let options: EntryOptions | null = null;
  let connectionError: string | null = null;
  try {
    options = await findEntryOptions();
  } catch (error) {
    connectionError = error instanceof Error ? error.message : String(error);
  }

  if (connectionError || !options) {
    return (
      <div className="bg-paper min-h-dvh px-4 py-8">
        <ConnectionErrorBlock message={connectionError ?? '読み込めませんでした。'} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 pt-5 pb-7">
      <NavbarSubtitle>myページ · 名前を選ぶ</NavbarSubtitle>
      <EntryGate
        competitionName={options.competitionName ?? ''}
        entrants={options.entrants}
        teams={options.teams}
        divisions={options.divisions}
        embedded
        afterEnterPath="/me"
      />
    </div>
  );
}
