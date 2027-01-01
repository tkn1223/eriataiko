'use client';

import { useMemo } from 'react';
import { NavbarSubtitle } from '@/mock/ui/navbar-subtitle';

/**
 * 上の帯の小見出し「対戦表 ・ 団体戦 3/6 対戦終了」（選んでいるタブの段）。作りは進行表の `MatchesSubtitle` と同じ。
 * その段の対戦が 1 つも無いときは「対戦表」だけ。
 */
export function BracketSubtitle({
  stageName,
  finishedCount,
  totalCount,
}: {
  stageName: string;
  finishedCount: number;
  totalCount: number;
}) {
  // 描き直しのたびに作り直すと、上の帯への差し込みを毎回やり直すので、値が変わったときだけ作る
  const content = useMemo(
    () => (
      <NavbarSubtitle>
        対戦表
        {totalCount > 0 && (
          <>
            {` ・ ${stageName} `}
            <span className="tabular">
              {finishedCount}/{totalCount}
            </span>{' '}
            対戦終了
          </>
        )}
      </NavbarSubtitle>
    ),
    [stageName, finishedCount, totalCount]
  );
  return content;
}
