import { matchWinner } from '@/domain/match-rules';
import { normalizeName } from '@/domain/name-search';
import type { BoardMatch } from '@/mock/ui/matches/types';

/**
 * 1c「探す」。選手名・チーム名の部分一致で試合を絞り、試合中 → これから → 終わった試合に分ける。
 * 候補を選ぶ段は挟まない（入力すれば結果がそのまま出る）。DB も画面も触らない。
 *
 * 仕様: docs/specs/2026-11-22-matches-redesign.md
 */

export type SearchResult = {
  live: BoardMatch[];
  upcoming: BoardMatch[];
  done: BoardMatch[];
  /**
   * 終わった試合のうち、探した側の勝ち数・負け数。探した側が決まらない試合は数えない。
   * 出してはいけないとき（`hideTeamRecord`）は null。
   */
  record: { wins: number; losses: number } | null;
};

function teamNameMatches(team: BoardMatch['teamA'], query: string): boolean {
  return normalizeName(team.teamName ?? '').includes(query);
}

function sideMatches(team: BoardMatch['teamA'], query: string): boolean {
  // 「予選1位」のような未定の枠の名前は誰でもないので当てない
  return (
    teamNameMatches(team, query) || team.players.some((name) => normalizeName(name).includes(query))
  );
}

/** コート番号・試合順の順。コートが未定・順番が未定のものは最後。 */
function byCourtAndOrder(a: BoardMatch, b: BoardMatch): number {
  const court = (match: BoardMatch) => match.courtNumber ?? Number.MAX_SAFE_INTEGER;
  const order = (match: BoardMatch) => match.orderInCourt ?? Number.MAX_SAFE_INTEGER;
  return court(a) - court(b) || order(a) - order(b);
}

/**
 * `hideTeamRecord` は順位の公開前。チーム名に当たったときの勝敗はチームごとの合計なので出さない
 * （仕様: docs/specs/2026-12-30-fifth-rules.md）。個人の名前だけに当たったときは出す。
 */
export function searchMatches(
  board: BoardMatch[],
  rawQuery: string,
  { hideTeamRecord }: { hideTeamRecord: boolean }
): SearchResult {
  const query = normalizeName(rawQuery);
  const record = { wins: 0, losses: 0 };
  const result: SearchResult = { live: [], upcoming: [], done: [], record };
  if (query === '') return result;

  const hits = board
    .filter((match) => sideMatches(match.teamA, query) || sideMatches(match.teamB, query))
    .sort(byCourtAndOrder);

  for (const match of hits) {
    if (match.status === 'live') result.live.push(match);
    else if (match.status === 'waiting') result.upcoming.push(match);
    else {
      result.done.push(match);
      const aHit = sideMatches(match.teamA, query);
      const bHit = sideMatches(match.teamB, query);
      const winner = matchWinner(match.scores, match.maxGameCount, match.ending);
      if (aHit !== bHit && winner !== null) {
        const searchedSide = aHit ? 'A' : 'B';
        if (winner === searchedSide) record.wins += 1;
        else record.losses += 1;
      }
    }
  }

  // 1 試合でもチーム名に当たっていたら丸ごと出さない（一部だけ数えた勝敗は、チームの勝敗に見える）
  const hitsTeamName = hits.some(
    (match) => teamNameMatches(match.teamA, query) || teamNameMatches(match.teamB, query)
  );
  return hideTeamRecord && hitsTeamName ? { ...result, record: null } : result;
}
