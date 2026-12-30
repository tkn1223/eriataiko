'use client';

import { useMemo } from 'react';
import { NavbarSubtitle } from '@/ui/navbar-subtitle';

/** 上の帯の小見出し「参加者一覧 · ◯名」。絞り込んでも全員の人数のまま。 */
export function ParticipantsSubtitle({ total }: { total: number }) {
  // 描き直しのたびに作り直すと、上の帯への差し込みを毎回やり直すので、値が変わったときだけ作る
  const content = useMemo(
    () => (
      <NavbarSubtitle>
        参加者一覧 · <span className="tabular">{total}</span>名
      </NavbarSubtitle>
    ),
    [total]
  );
  return content;
}
