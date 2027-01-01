import 'server-only';

import { cache } from 'react';
import { createSupabaseServerClient } from '@/db/server';
import { MOCK_HELD_ON } from '@/config/mock';
import type { ReleaseState } from '@/domain/release';

/**
 * 「いまの大会」（`is_current` が true の 1 件）。無ければ null。読み取りだけ。
 *
 * **1 回のリクエストの中で何度呼んでも、読みに行くのは 1 回だけ**（React の `cache`）。
 * ヘッダー（`src/app/(app)/layout.tsx`）・ページの確認（`src/server/page-access.ts`）・
 * 各ページから呼ばれるので、素直に書くと 1 画面で何回も読むことになる。体育館の電波は細い。
 * 公開の状態も同じ 1 回で読む。
 */
export const findCurrentCompetition = cache(
  async (): Promise<{ id: string; name: string; release: ReleaseState } | null> => {
    const { data, error } = await createSupabaseServerClient()
      .from('competitions')
      .select('id, name, participants_released, draw_released, entry_released, standings_released')
      .eq('is_current', true)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: data.id,
      name: data.name,
      release: {
        participantsReleased: data.participants_released,
        drawReleased: data.draw_released,
        entryReleased: data.entry_released,
        standingsReleased: data.standings_released,
      },
    };
  }
);

/**
 * 試し用の大会（mock/ の画面が見る大会）。開催日で見分ける。まだ入れていなければ null。
 * 「いまの大会」は、開催日が同じでも返さない（本物を試し用として扱わないため）。
 */
export const findMockCompetition = cache(async (): Promise<{ id: string; name: string } | null> => {
  const { data, error } = await createSupabaseServerClient()
    .from('competitions')
    .select('id, name')
    .eq('held_on', MOCK_HELD_ON)
    .eq('is_current', false)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
});
