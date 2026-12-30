import type { Screen } from '@/domain/release';
import type { PageAccess } from '@/server/page-access';
import { ClosedScreen } from '@/ui/components/closed-screen';
import { ConnectionErrorBlock } from '@/ui/components/connection-error-block';

/** `checkPageAccess` が「開けない」と答えたときに出すもの（公開前・つながらない）。 */
export function blockedScreen(screen: Screen, access: Exclude<PageAccess, { kind: 'open' }>) {
  if (access.kind === 'closed') {
    return <ClosedScreen screen={screen} participantsReleased={access.participantsReleased} />;
  }
  return (
    <div className="bg-paper min-h-dvh px-4 py-8">
      <ConnectionErrorBlock message={access.message} />
    </div>
  );
}
