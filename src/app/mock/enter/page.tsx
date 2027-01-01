import { redirect } from 'next/navigation';
import { pageMetadata } from '@/config/page-meta';
import { isAdmin } from '@/server/admin-session';
import { loadMockViewer } from '@/server/mock-page';
import { AdminSettingsLink } from '@/ui/admin/admin-login';
import { ConnectionErrorBlock } from '@/mock/ui/components/connection-error-block';
import { EntryGate } from '@/mock/ui/enter/entry-gate';
import { MockBanner } from '@/mock/only/mock-banner';
import { MockMissing } from '@/mock/only/mock-missing';

// 入場状態（Cookie）を見るので常に動的レンダリング
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('enter');

/**
 * 試し用の入場画面。本物（`src/app/enter`）と同じ部品・同じ流れで、試し用の 72 人から選ぶ。
 * 公開の設定は見ない（理由は `src/server/mock-page.ts`）。
 */
export default async function MockEnterPage() {
  let viewer: Awaited<ReturnType<typeof loadMockViewer>> | null = null;
  let connectionError: string | null = null;
  try {
    viewer = await loadMockViewer();
  } catch (error) {
    connectionError = error instanceof Error ? error.message : String(error);
  }

  // 入場済みの人には出さない（本物と同じ）。try の外で呼ぶ（redirect は例外を投げて止める作り）
  if (viewer?.session) redirect('/mock/courts');

  const admin = await isAdmin();

  return (
    <div className="bg-paper min-h-dvh">
      <MockBanner />
      {connectionError !== null ? (
        <div className="px-4 py-8">
          <ConnectionErrorBlock message={connectionError} />
        </div>
      ) : !viewer?.options ? (
        <MockMissing />
      ) : (
        <EntryGate
          competitionName={viewer.competition.name}
          entrants={viewer.options.entrants}
          teams={viewer.options.teams}
          divisions={viewer.options.divisions}
          sessionPath="/api/mock/session"
          afterEnterPath="/mock/courts"
          footer={admin ? <AdminSettingsLink /> : undefined}
        />
      )}
    </div>
  );
}
