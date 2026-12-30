/**
 * 経緯: docs/specs/2026-09-21-standings.md
 *
 * 受け入れ基準をそのままテスト名にしている。実装前にこのファイルを走らせて
 * 赤（失敗）になることを確かめてから src/domain/standings.ts を書いた。
 */
import { describe, expect, test } from 'vitest';
import {
  matchupResult,
  buildStandings,
  type MatchInput,
  type MatchupInput,
} from '@/domain/standings';
import type { GameScore } from '@/domain/scoring';

/** 0-0 の枠を挟まず、played なゲームだけを渡す最短のヘルパー。 */
function game(gameNumber: number, sideAScore: number, sideBScore: number): GameScore {
  return { gameNumber, sideAScore, sideBScore };
}

/** matchupResult に渡す「終わった試合」を組み立てる。maxGameCount は 1 固定（予選想定）。 */
function doneMatch(sideAScore: number, sideBScore: number, maxGameCount = 1): MatchInput {
  return {
    maxGameCount,
    gameScores: [game(1, sideAScore, sideBScore)],
    status: 'done',
    ending: 'normal',
  };
}

describe('棄権は点数に関係なく相手の勝ち（順位表と対戦の勝ちがそろう）', () => {
  const retiredA: MatchInput = {
    maxGameCount: 1,
    gameScores: [game(1, 21, 10)],
    status: 'done',
    ending: 'retired_side_a',
  };

  test('点数で勝っている A 側が棄権した試合は、対戦の勝ち試合数で B の勝ちに数える', () => {
    expect(matchupResult([retiredA]).wonMatches).toEqual([0, 1]);
  });

  test('順位表でも、棄権した側が負け・相手が勝ち。総得点は入っている点のまま', () => {
    const rows = buildStandings(
      [{ teamId: 't1' }, { teamId: 't2' }],
      [
        {
          sideATeamId: 't1',
          sideBTeamId: 't2',
          stageFormat: 'league',
          stageSortOrder: 10,
          matches: [retiredA],
        },
      ]
    );
    const t1 = rows.find((r) => r.teamId === 't1')!;
    const t2 = rows.find((r) => r.teamId === 't2')!;
    expect([t1.stageWins, t1.matchWins, t1.totalPoints]).toEqual([0, 0, 21]);
    expect([t2.stageWins, t2.matchWins, t2.totalPoints]).toEqual([1, 1, 10]);
  });
});

describe('matchupResult（対戦 1 つの結果）', () => {
  test('対戦の中の試合が全部終わっていれば、勝ち試合数の多いチームがその対戦の勝ちになる', () => {
    const result = matchupResult([doneMatch(21, 10), doneMatch(21, 15), doneMatch(10, 21)]);

    expect(result).toEqual({ finished: true, winner: 'A', wonMatches: [2, 1] });
  });

  test('中の試合が 1 つでも終わっていなければ、その対戦の勝ちは決まっていない扱いになる', () => {
    const result = matchupResult([
      doneMatch(21, 10),
      { maxGameCount: 1, gameScores: [game(1, 15, 12)], status: 'live', ending: 'normal' },
    ]);

    expect(result.finished).toBe(false);
    expect(result.winner).toBeNull();
  });

  test('中の勝ち数が同数のとき、引き分け（どちらも勝ちでも負けでもない）になる', () => {
    const result = matchupResult([doneMatch(21, 10), doneMatch(10, 21)]);

    expect(result).toEqual({ finished: true, winner: null, wonMatches: [1, 1] });
  });

  test('0 対 0 のゲームは数えない（既存の playedGameScores を通す）', () => {
    // 上限 3 ゲームの枠のうち、まだ行われていない 2 ゲーム目・3 ゲーム目は 0 対 0 のまま。
    const match: MatchInput = {
      maxGameCount: 3,
      gameScores: [game(1, 21, 15), game(2, 0, 0), game(3, 0, 0)],
      status: 'done',
      ending: 'normal',
    };

    const result = matchupResult([match]);

    expect(result).toEqual({ finished: true, winner: 'A', wonMatches: [1, 0] });
  });

  test('上限 3 ゲームの試合を 1-0 で終了したとき、その試合はゲームを多く取った側の勝ちになる', () => {
    const match: MatchInput = {
      maxGameCount: 3,
      gameScores: [game(1, 21, 19), game(2, 0, 0), game(3, 0, 0)],
      status: 'done',
      ending: 'normal',
    };

    const result = matchupResult([match]);

    expect(result).toEqual({ finished: true, winner: 'A', wonMatches: [1, 0] });
  });

  test('対戦の中の試合が 0 件なら、勝ちは決まっていない扱いになる', () => {
    const result = matchupResult([]);

    expect(result).toEqual({ finished: false, winner: null, wonMatches: [0, 0] });
  });

  test('0 対 0 だけの試合（まだ 1 点も入っていない）は終わっていても勝敗が付かない', () => {
    const match: MatchInput = {
      maxGameCount: 1,
      gameScores: [game(1, 0, 0)],
      status: 'done',
      ending: 'normal',
    };

    const result = matchupResult([match]);

    expect(result).toEqual({ finished: true, winner: null, wonMatches: [0, 0] });
  });
});

/** 仕様: docs/specs/2026-12-30-fifth-rules.md（PR 2） */
describe('buildStandings（順位表）', () => {
  const teamA = { teamId: 'team-a' };
  const teamB = { teamId: 'team-b' };
  const teamC = { teamId: 'team-c' };
  const teamD = { teamId: 'team-d' };

  const WARMUP = 10;
  const BATTLE = 20;

  function matchup(
    stageSortOrder: number,
    sideATeamId: string,
    sideBTeamId: string,
    matches: MatchInput[],
    stageFormat = 'league'
  ): MatchupInput {
    return { sideATeamId, sideBTeamId, stageFormat, stageSortOrder, matches };
  }
  const warmup = (a: string, b: string, matches: MatchInput[]) => matchup(WARMUP, a, b, matches);
  const battle = (a: string, b: string, matches: MatchInput[]) => matchup(BATTLE, a, b, matches);
  const liveMatch: MatchInput = {
    maxGameCount: 1,
    gameScores: [game(1, 9, 3)],
    status: 'live',
    ending: 'normal',
  };

  const rowOf = (rows: ReturnType<typeof buildStandings>, teamId: string) =>
    rows.find((row) => row.teamId === teamId)!;
  const order = (rows: ReturnType<typeof buildStandings>) => rows.map((row) => row.teamId);

  test('①団体戦の勝ち数が多いほうが上（試合の勝ち数と総得点で負けていても）', () => {
    const rows = buildStandings(
      [teamA, teamB, teamC],
      [
        warmup('team-a', 'team-c', [doneMatch(15, 0), doneMatch(15, 0), doneMatch(15, 0)]),
        battle('team-b', 'team-c', [doneMatch(15, 13)]),
      ]
    );

    expect(rowOf(rows, 'team-b').stageWins).toBe(1);
    expect(rowOf(rows, 'team-a').stageWins).toBe(0);
    expect(rowOf(rows, 'team-a').matchWins).toBeGreaterThan(rowOf(rows, 'team-b').matchWins);
    expect(order(rows)[0]).toBe('team-b');
  });

  test('①が同じなら②試合の勝ち数で決まる（総得点で負けていても）', () => {
    const rows = buildStandings(
      [teamA, teamB, teamC],
      [
        warmup('team-a', 'team-c', [doneMatch(20, 22), doneMatch(20, 22)]),
        warmup('team-b', 'team-c', [doneMatch(15, 13), doneMatch(15, 13)]),
        // 団体戦の段があるので、前哨戦の対戦の勝ちは①に数えない
        battle('team-c', 'team-d', [liveMatch]),
      ]
    );

    expect(rowOf(rows, 'team-a').stageWins).toBe(rowOf(rows, 'team-b').stageWins);
    expect(rowOf(rows, 'team-a').matchWins).toBeLessThan(rowOf(rows, 'team-b').matchWins);
    expect(rowOf(rows, 'team-a').totalPoints).toBeGreaterThan(rowOf(rows, 'team-b').totalPoints);
    expect(order(rows).indexOf('team-b')).toBeLessThan(order(rows).indexOf('team-a'));
  });

  test('①②が同じなら③総得点（取った点の合計。差ではない）で決まる', () => {
    // A は 0-1 勝 1 敗で取った点が多いが失点も多い。B は差では上
    const rows = buildStandings(
      [teamA, teamB, teamC, teamD],
      [
        warmup('team-a', 'team-c', [doneMatch(20, 22), doneMatch(15, 13)]),
        warmup('team-b', 'team-d', [doneMatch(10, 15), doneMatch(15, 0)]),
      ]
    );

    expect(rowOf(rows, 'team-a').matchWins).toBe(rowOf(rows, 'team-b').matchWins);
    expect(rowOf(rows, 'team-a').totalPoints).toBe(35);
    expect(rowOf(rows, 'team-b').totalPoints).toBe(25);
    expect(order(rows).indexOf('team-a')).toBeLessThan(order(rows).indexOf('team-b'));
  });

  test('①②③が同じなら④直接対決（並んだチームどうしの団体戦の勝ち数）で決まる', () => {
    // A と B は 1 勝 1 敗・試合の勝ち 1・総得点 25 で並ぶ。直接対決は B の勝ち
    const rows = buildStandings(
      [teamA, teamB, teamC, teamD],
      [
        battle('team-b', 'team-a', [doneMatch(15, 10)]),
        battle('team-a', 'team-c', [doneMatch(15, 12)]),
        battle('team-d', 'team-b', [doneMatch(15, 10)]),
      ]
    );

    const [a, b] = [rowOf(rows, 'team-a'), rowOf(rows, 'team-b')];
    expect([a.stageWins, a.matchWins, a.totalPoints]).toEqual([
      b.stageWins,
      b.matchWins,
      b.totalPoints,
    ]);
    expect(order(rows).indexOf('team-b')).toBeLessThan(order(rows).indexOf('team-a'));
    expect(b.rank).toBeLessThan(a.rank);
  });

  test('④は団体戦の対戦だけを数える（前哨戦の直接対決は数えない）', () => {
    // 前哨戦では B が A に勝っているが、①〜③は並ぶ。団体戦の直接対決は引き分け
    const rows = buildStandings(
      [teamA, teamB, teamC, teamD],
      [
        warmup('team-b', 'team-a', [doneMatch(15, 10)]),
        warmup('team-a', 'team-c', [doneMatch(15, 10)]),
        warmup('team-d', 'team-b', [doneMatch(15, 10)]),
        battle('team-a', 'team-b', [doneMatch(15, 10), doneMatch(10, 15)]),
      ]
    );

    expect(rows.map((row) => [row.teamId, row.rank])).toEqual([
      ['team-a', 1],
      ['team-b', 1],
      ['team-d', 3],
      ['team-c', 4],
    ]);
  });

  test('前哨戦の対戦に勝っても①の勝ち数は増えない。②③には入る', () => {
    const rows = buildStandings(
      [teamA, teamB],
      [
        warmup('team-a', 'team-b', [doneMatch(15, 3)]),
        battle('team-a', 'team-b', [doneMatch(15, 12), liveMatch]),
      ]
    );

    const a = rowOf(rows, 'team-a');
    expect([a.stageWins, a.matchWins, a.totalPoints]).toEqual([0, 2, 30]);
  });

  test('②③は対戦の途中でも終わった試合を数える。試合中の点は数えない', () => {
    const rows = buildStandings(
      [teamA, teamB],
      [battle('team-a', 'team-b', [doneMatch(15, 12), liveMatch])]
    );

    const [a, b] = [rowOf(rows, 'team-a'), rowOf(rows, 'team-b')];
    expect([a.stageWins, a.matchWins, a.totalPoints]).toEqual([0, 1, 15]);
    expect([b.stageWins, b.matchWins, b.totalPoints]).toEqual([0, 0, 12]);
  });

  test('総得点は全ゲームの合計（まだ行われていない 0 対 0 の枠は足さない）', () => {
    const threeGames: MatchInput = {
      maxGameCount: 3,
      gameScores: [game(1, 15, 10), game(2, 12, 15), game(3, 5, 3)],
      status: 'done',
      ending: 'normal',
    };
    const rows = buildStandings([teamA, teamB], [battle('team-a', 'team-b', [threeGames])]);

    expect(rowOf(rows, 'team-a').totalPoints).toBe(32);
    expect(rowOf(rows, 'team-b').totalPoints).toBe(28);
  });

  test('①〜④がすべて同じチームは同順位になり、次の順位は人数ぶん飛ぶ（1,2,2,4）', () => {
    const rows = buildStandings(
      [teamA, teamB, teamC, teamD],
      [
        warmup('team-a', 'team-d', [doneMatch(15, 0), doneMatch(15, 0)]),
        warmup('team-b', 'team-d', [doneMatch(15, 0)]),
        warmup('team-c', 'team-d', [doneMatch(15, 0)]),
      ]
    );

    expect(rows.map((row) => [row.teamId, row.rank])).toEqual([
      ['team-a', 1],
      ['team-b', 2],
      ['team-c', 2],
      ['team-d', 4],
    ]);
  });

  test('3 チームが三すくみで直接対決でも並ぶと、3 チームとも同順位になる', () => {
    const rows = buildStandings(
      [teamA, teamB, teamC, teamD],
      [
        battle('team-a', 'team-b', [doneMatch(15, 10)]),
        battle('team-b', 'team-c', [doneMatch(15, 10)]),
        battle('team-c', 'team-a', [doneMatch(15, 10)]),
      ]
    );

    expect(rows.map((row) => row.rank)).toEqual([1, 1, 1, 4]);
  });

  test('3 チームが並んで直接対決で 1 チームだけ抜けたら、残りは比べ直さず同順位にする（1,2,2,4）', () => {
    // A・B・C は 1 勝・試合の勝ち 1・総得点 25 で並ぶ。3 チームの中の対戦は「A が B に勝ち」だけ
    const rows = buildStandings(
      [teamC, teamB, teamA, teamD],
      [
        battle('team-a', 'team-b', [doneMatch(15, 10)]),
        battle('team-d', 'team-b', [doneMatch(0, 15)]),
        battle('team-c', 'team-d', [doneMatch(15, 0)]),
        warmup('team-a', 'team-d', [doneMatch(10, 15)]),
        warmup('team-c', 'team-d', [doneMatch(10, 15)]),
      ]
    );

    expect(rows.map((row) => [row.teamId, row.rank])).toEqual([
      ['team-a', 1],
      ['team-c', 2],
      ['team-b', 2],
      ['team-d', 4],
    ]);
  });

  test('対戦が 0 件でも、全チームが 0 で同順位。並びは入力順のまま', () => {
    const rows = buildStandings([teamA, teamB, teamC], []);

    expect(order(rows)).toEqual(['team-a', 'team-b', 'team-c']);
    for (const row of rows) {
      expect([row.stageWins, row.matchWins, row.totalPoints, row.rank]).toEqual([0, 0, 0, 1]);
    }
  });

  test('団体戦の引き分けの対戦は、どちらの①にも数えない', () => {
    const rows = buildStandings(
      [teamA, teamB],
      [battle('team-a', 'team-b', [doneMatch(15, 10), doneMatch(10, 15)])]
    );

    expect(rows.map((row) => row.stageWins)).toEqual([0, 0]);
  });

  test('チーム一覧に無いチームとの対戦は、一覧にあるチームの成績だけに数える', () => {
    const rows = buildStandings([teamA], [battle('team-a', 'team-unknown', [doneMatch(15, 10)])]);

    expect(rows).toHaveLength(1);
    expect([rows[0].stageWins, rows[0].matchWins, rows[0].totalPoints]).toEqual([1, 1, 15]);
  });

  test('トーナメントの段の対戦は数えない（並びがいちばん後ろでも①の段にしない）', () => {
    const league = [battle('team-a', 'team-b', [doneMatch(15, 10)])];
    const knockout = matchup(30, 'team-b', 'team-a', [doneMatch(21, 0)], 'knockout');

    expect(buildStandings([teamA, teamB], [...league, knockout])).toEqual(
      buildStandings([teamA, teamB], league)
    );
  });
});
