import NextLink from 'next/link';
import { UsersIcon } from '@/mock/ui/icons';

/**
 * 対戦表の一番上の「参加者一覧 ◯名 ›」。下のメニューは増やさず、ここから開く。
 * 人数が読めなかったとき（null）は、人数を出さずにリンクだけ出す。
 */
export function ParticipantsLink({ count }: { count: number | null }) {
  return (
    <NextLink
      href="/participants"
      data-testid="participants-link"
      className="court-card mb-3 flex min-h-12 items-center gap-3 rounded-[14px] px-[14px] py-2"
    >
      <UsersIcon className="text-gold-ink size-5 shrink-0" />
      <span className="flex-1 text-[14.5px] font-black">参加者一覧</span>{' '}
      <span className="text-icon-muted text-[14px] font-bold">
        {count !== null && <span className="tabular">{count}名</span>}
        <span aria-hidden="true"> ›</span>
      </span>
    </NextLink>
  );
}
