'use client';

import NextLink from 'next/link';
import { useState, type ReactNode } from 'react';
import { Page } from 'konsta/react';
import { AppHrefProvider } from '@/mock/ui/app-href';
import { BottomNav } from '@/mock/ui/bottom-nav';
import { GearIcon, ShuttleIcon } from '@/mock/ui/icons';
import type { MenuHref } from '@/domain/release';
import { NavbarSubtitleSetterContext } from '@/mock/ui/navbar-subtitle';

/**
 * メニュー付き画面すべての外枠。
 *
 * Konsta のコンポーネントはクライアント専用なので、Server Component の
 * layout.tsx からはこれを挟んで使う（layout.tsx が直接 konsta を import すると
 * createContext が無くてビルドが落ちる）。
 *
 * 見た目は黒・金・白（色は globals.css の @theme。docs/specs/2026-11-15-courts-redesign.md）。
 * 背景は #FAF9F7、上の帯はほぼ黒の斜めのにじみ・右上の金の光・下の端の金の細い弧に、白い羽根と金の軸のシャトルの印と白い明朝の大会名。
 * 帯は低め（副題があって 60px）で、シャトルと文字は帯の真ん中にそろえる（2026-11-26 yosuke さんが 5 案から選んだ）。
 * 大会名の下は、普段は空。画面が `NavbarSubtitle`（`navbar-subtitle.tsx`）を描いたときだけ、
 * 薄い灰色の文字で一言を出す（試合速報の「予選リーグ 1/3 試合」）。ほかの画面の帯は大会名だけ。
 *
 * **大会名は決め打ちせず、渡されたものを出す。** 表（`competitions.name`）から
 * 読むのは layout.tsx の役目。ここは画面の部品なので DB を知らない。
 *
 * **管理者の画面は参加者と同じで、違いは帯の右の［管理］だけ。**
 */
export function AppShell({
  title,
  menu,
  isAdmin = false,
  hrefPrefix = '',
  children,
}: {
  title: string;
  /** 下のメニューに出す行き先。省略は当日の 4 つ。 */
  menu?: readonly MenuHref[];
  isAdmin?: boolean;
  /** 画面の中のリンクの頭に付ける文字（試し用の画面は '/mock'）。 */
  hrefPrefix?: string;
  children: ReactNode;
}) {
  const [subtitle, setSubtitle] = useState<ReactNode>(null);

  return (
    <AppHrefProvider prefix={hrefPrefix}>
      <NavbarSubtitleSetterContext.Provider value={setSubtitle}>
        <Page colors={{ bgIos: 'bg-page', bgMaterial: 'bg-page' }}>
          <header className="app-bar sticky top-0 z-10 px-[18px] pt-[calc(8px+env(safe-area-inset-top))] pb-[13px]">
            {/* シャトルと文字をひとかたまりにして帯の真ん中に置く。大会名が長いときは文字の側が縮んで … になる */}
            {/* ［管理］があるときは左右に同じだけ空ける。大会名が中央のまま、ボタンに重ならない */}
            <div
              className={`flex items-center justify-center gap-3 ${isAdmin ? 'relative px-[46px]' : ''}`}
            >
              <ShuttleIcon className="size-9 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]" />
              <div className="font-mincho min-w-0 text-center">
                {/* 見出しとして扱われるよう h1 にする */}
                <h1 className="truncate text-[18px] leading-[23px] font-semibold tracking-[0.025em] text-white">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-bar-sub mt-px truncate text-[12px] leading-[15px] font-normal">
                    {subtitle}
                  </p>
                )}
              </div>
              {isAdmin && (
                // 帯の直下に置くと `.app-bar > *` が位置の指定を上書きするので、この列の中に置く
                <NextLink
                  href="/admin/releases"
                  className="absolute top-1/2 -right-2.5 flex min-h-11 min-w-12 -translate-y-1/2 flex-col items-center justify-center rounded-[11px] border border-white/25 px-2 text-[11px] leading-[14px] font-bold text-white"
                >
                  <GearIcon className="size-5" />
                  管理
                </NextLink>
              )}
            </div>
          </header>
          {children}
          {/* 一番下の内容が、画面に貼り付いたメニューの裏に隠れないための余白 */}
          <div aria-hidden="true" className="h-24" />
        </Page>
        <BottomNav items={menu} />
      </NavbarSubtitleSetterContext.Provider>
    </AppHrefProvider>
  );
}
