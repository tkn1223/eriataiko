import { TOURNAMENT_NAME } from '@/config/tournament';
import { MATCH_DAY_MENU } from '@/domain/release';
import { isAdmin } from '@/server/admin-session';
import { loadMockViewer } from '@/server/mock-page';
import { AppShell } from '@/mock/ui/app-shell';
import { ConnectionErrorBlock } from '@/mock/ui/components/connection-error-block';
import { MockBanner } from '@/mock/only/mock-banner';
import { MockMissing } from '@/mock/only/mock-missing';

// 入場状態（Cookie）を見るので常に動的レンダリング
export const dynamic = 'force-dynamic';

/**
 * 試し用の画面の外枠。本物の外枠（`(app)/layout.tsx`）とは独立して置き、帯を足す。
 * 入場画面（`mock/enter`）は本物と同じくメニューを持たないので、この外枠の外に置く。
 *
 * **公開の確認（`checkPageAccess`）はしない。** 理由は `src/server/mock-page.ts`。
 *
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */
export default async function MockLayout({ children }: LayoutProps<'/mock'>) {
  // 管理者には本物と同じ［管理］を出す（ホーム画面から開くと、戻るボタンが無いため）
  const admin = await isAdmin();
  let competition: Awaited<ReturnType<typeof loadMockViewer>>['competition'] = null;
  let connectionError: string | null = null;
  try {
    competition = (await loadMockViewer()).competition;
  } catch (error) {
    connectionError = error instanceof Error ? error.message : String(error);
  }

  return (
    <AppShell
      title={competition?.name ?? TOURNAMENT_NAME}
      menu={MATCH_DAY_MENU}
      isAdmin={admin}
      hrefPrefix="/mock"
    >
      <MockBanner />
      {connectionError !== null ? (
        <div className="px-4 py-8">
          <ConnectionErrorBlock message={connectionError} />
        </div>
      ) : competition === null ? (
        <MockMissing />
      ) : (
        children
      )}
    </AppShell>
  );
}
