import { Fragment } from 'react';
import { TOURNAMENT_NAME } from '@/config/tournament';
import { MATCH_DAY_MENU } from '@/domain/release';
import { loadMockViewer } from '@/server/mock-page';
import { AppShell } from '@/ui/app-shell';
import { ConnectionErrorBlock } from '@/ui/components/connection-error-block';
import { ErrorBlock } from '@/ui/components/error-block';
import { MockBanner } from '@/ui/mock/mock-banner';
import { MockPersonPicker } from '@/ui/mock/mock-person-picker';

// 入場状態（Cookie）を見るので常に動的レンダリング
export const dynamic = 'force-dynamic';

/**
 * 試し用の画面の外枠。本物の外枠（`(app)/layout.tsx`）とは独立して置き、帯と「いまの自分」欄を足す。
 *
 * **公開の確認（`checkPageAccess`）はしない。** 理由は `src/server/mock-page.ts`。
 *
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */
export default async function MockLayout({ children }: LayoutProps<'/mock'>) {
  let viewer: Awaited<ReturnType<typeof loadMockViewer>> | null = null;
  let connectionError: string | null = null;
  try {
    viewer = await loadMockViewer();
  } catch (error) {
    connectionError = error instanceof Error ? error.message : String(error);
  }

  const selected = viewer?.me?.playerId ?? (viewer?.session ? 'viewer' : '');

  return (
    <AppShell
      title={viewer?.competition?.name ?? TOURNAMENT_NAME}
      menu={MATCH_DAY_MENU}
      hrefPrefix="/mock"
    >
      <MockBanner />
      {connectionError !== null ? (
        <div className="px-4 py-8">
          <ConnectionErrorBlock message={connectionError} />
        </div>
      ) : !viewer?.options ? (
        <div className="px-4 py-8">
          <ErrorBlock
            heading="試し用の大会がまだ入っていません"
            message="運営の方に確認してください。"
          />
        </div>
      ) : (
        <>
          <MockPersonPicker
            entrants={viewer.options.entrants}
            teams={viewer.options.teams}
            selected={selected}
          />
          {/* 人を選び直したら画面を作り直す（前の人の表示を持ち越さない） */}
          <Fragment key={selected}>{children}</Fragment>
        </>
      )}
    </AppShell>
  );
}
