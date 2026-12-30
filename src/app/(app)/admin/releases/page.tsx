import { redirect } from 'next/navigation';
import { findCurrentCompetition } from '@/db/competition';
import { isAdmin } from '@/server/admin-session';
import { ReleaseSettings } from '@/ui/admin/release-settings';
import { ConnectionErrorBlock } from '@/ui/components/connection-error-block';
import { ErrorBlock } from '@/ui/components/error-block';
import { pageMetadata } from '@/config/page-meta';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata('adminReleases');

/**
 * 公開の設定。管理者だけが開ける。切り替えは `PUT /api/admin/releases`。
 *
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 2）
 */
export default async function Page() {
  if (!(await isAdmin())) redirect('/');

  let competition = null;
  let connectionError: string | null = null;
  try {
    competition = await findCurrentCompetition();
  } catch (error) {
    connectionError = error instanceof Error ? error.message : String(error);
  }

  if (competition) return <ReleaseSettings release={competition.release} />;

  return (
    <div className="bg-paper min-h-dvh px-4 py-8">
      {connectionError ? (
        <ConnectionErrorBlock message={connectionError} />
      ) : (
        <ErrorBlock heading="大会の情報が見つかりません" message="運営の方に確認してください。" />
      )}
    </div>
  );
}
