'use client';

import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import { PARTICIPANTS_TAB, TABS } from '@/config/tabs';
import { useHrefPrefix } from '@/mock/ui/app-href';
import { MATCH_DAY_MENU, type MenuHref } from '@/domain/release';
import { BadgeIcon, BracketIcon, ScheduleIcon, ShuttleSpeedIcon, UsersIcon } from '@/mock/ui/icons';

const ICONS = {
  live: ShuttleSpeedIcon,
  calendar: ScheduleIcon,
  tree: BracketIcon,
  user: BadgeIcon,
  users: UsersIcon,
} as const;

const ALL_TABS = [PARTICIPANTS_TAB, ...TABS];

/**
 * 画面下のメニュー。ほぼ黒の縦のにじみで、いま開いている項目だけ金色の文字と下に光る金の線、ほかは薄い灰色
 * （色は globals.css の @theme。docs/specs/2026-11-15-courts-redesign.md）。
 *
 * 片手・汗ばんだ指で押されるので、親指の届く下側に置き、1 項目の高さは 44px（押しやすさの下限）。
 * メニュー全体は上の帯と同じ 60pxで、文字も上の帯と同じ明朝（2026-11-26 yosuke さん）。
 * 画面に貼り付けて（fixed）スクロールしても消えないようにする。
 * メニューの増減は src/config/tabs.ts を直す。公開の状態でどれを出すかは `items` で受け取る。
 */
export function BottomNav({ items = MATCH_DAY_MENU }: { items?: readonly MenuHref[] }) {
  // 試し用の画面（/mock/...）では、頭の文字を外して比べ、行き先には付ける
  const prefix = useHrefPrefix();
  const fullPathname = usePathname();
  const pathname = fullPathname.startsWith(`${prefix}/`)
    ? fullPathname.slice(prefix.length)
    : fullPathname;
  const tabs = ALL_TABS.filter((tab) => items.includes(tab.href));
  // 「参加者」が無いとき、参加者一覧は対戦表の中から開く画面なので「対戦表」を現在地にする
  const currentPath =
    pathname === '/participants' && !items.includes('/participants') ? '/bracket' : pathname;

  if (tabs.length === 0) return null;

  return (
    <nav
      aria-label="メインメニュー"
      className="app-nav fixed bottom-0 left-0 z-20 grid w-full auto-cols-fr grid-flow-col px-1 pt-1.5 pb-[calc(10px+env(safe-area-inset-bottom))]"
    >
      {tabs.map((tab) => {
        // /matches/[matchId] や /matches/[matchId]/correct でも「進行表」を現在地にする
        const isCurrent = currentPath === tab.href || currentPath.startsWith(`${tab.href}/`);
        const Icon = ICONS[tab.icon];

        return (
          <NextLink
            key={tab.href}
            href={`${prefix}${tab.href}`}
            // 色だけでは現在地が伝わらない人のための印
            aria-current={isCurrent ? 'page' : undefined}
            className={`font-mincho relative flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11.5px] leading-[14px] font-semibold ${
              isCurrent ? 'app-nav-active' : ''
            }`}
          >
            <Icon className="size-6" />
            {tab.label}
          </NextLink>
        );
      })}
    </nav>
  );
}
