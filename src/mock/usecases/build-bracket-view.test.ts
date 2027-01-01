import { describe, expect, test } from 'vitest';
import {
  buildBracketView,
  type BracketViewInput,
  type BracketViewMatchRow,
  type BracketViewMatchupRow,
} from '@/mock/usecases/build-bracket-view';

/**
 * 対戦表（/bracket）を DB の行から組み立てる計算を、DB を使わずに確かめる。
 * 仕様: docs/specs/2026-10-07-bracket-real-data.md
 *
 * 受け入れ基準をそのままテスト名にしている。実装前にこのファイルを走らせて
 * 赤（失敗）になることを確かめてから src/usecases/build-bracket-view.ts を書いた。
 */

const TEAMS = [
  { id: 'team-1', teamNumber: 1, name: '愛知南', sortOrder: 10 },
  { id: 'team-2', teamNumber: 2, name: '愛知中央', sortOrder: 20 },
  { id: 'team-3', teamNumber: 3, name: '愛知北', sortOrder: 30 },
  { id: 'team-4', teamNumber: 4, name: '愛知西', sortOrder: 40 },
];
const DIVISIONS = [
  { id: 'div-1', name: '1部', sortOrder: 10 },
  { id: 'div-2', name: '2部', sortOrder: 20 },
];

/** 1 ゲームだけの試合（上限 1）。 */
function match(
  id: string,
  status: 'done' | 'live' | 'waiting',
  scores: [number, number] | null,
  overrides: Partial<BracketViewMatchRow> = {}
): BracketViewMatchRow {
  return {
    id,
    status,
    ending: 'normal',
    maxGameCount: 1,
    divisionId: 'div-1',
    orderInMatchup: 1,
    players: [],
    gameScores: scores ? [{ gameNumber: 1, sideAScore: scores[0], sideBScore: scores[1] }] : [],
    ...overrides,
  };
}

function leagueMatchup(
  id: string,
  teamA: string,
  teamB: string,
  matches: BracketViewMatchRow[],
  sortOrder = 10
): BracketViewMatchupRow {
  return {
    id,
    stageId: 'stage-league',
    stageFormat: 'league',
    stageSortOrder: 10,
    roundName: '予選 1回戦',
    sortOrder,
    sideATeamId: teamA,
    sideBTeamId: teamB,
    sideASlotLabel: null,
    sideBSlotLabel: null,
    matches,
  };
}

/** 対戦が属する段の一覧（段の名前は id で決める）。 */
function stagesOf(matchups: BracketViewMatchupRow[]) {
  const names: Record<string, string> = {
    'stage-league': '予選リーグ',
    'stage-ko': '決勝トーナメント',
  };
  return [...new Map(matchups.map((m) => [m.stageId, m])).values()].map((m) => ({
    id: m.stageId,
    name: names[m.stageId] ?? m.stageId,
    format: m.stageFormat,
    sortOrder: m.stageSortOrder,
  }));
}

function input(
  matchups: BracketViewMatchupRow[],
  overrides: Partial<BracketViewInput> = {}
): BracketViewInput {
  return {
    myTeamId: null,
    divisions: DIVISIONS,
    teams: TEAMS,
    stages: stagesOf(matchups),
    matchups,
    truncated: false,
    ...overrides,
  };
}

describe('星取表のマス（対戦の状態と数字）', () => {
  test('中の試合が全部終わった対戦は「終了」になり、数字は勝ち試合数になる', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'done', [21, 10]),
          match('b', 'done', [21, 15], { orderInMatchup: 2 }),
          match('c', 'done', [10, 21], { orderInMatchup: 3 }),
        ]),
      ])
    );

    expect(view.leagueCards).toHaveLength(1);
    expect(view.leagueCards[0]).toMatchObject({
      teamA: 1,
      teamB: 2,
      status: 'done',
      gamesWonA: 2,
      gamesWonB: 1,
    });
  });

  test('中の試合が全部まだの対戦は「未」になり、数字は持たない', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'waiting', null),
          match('b', 'waiting', null, { orderInMatchup: 2 }),
        ]),
      ])
    );

    expect(view.leagueCards[0].status).toBe('waiting');
    expect(view.leagueCards[0].gamesWonA).toBeUndefined();
    expect(view.leagueCards[0].gamesWonB).toBeUndefined();
  });

  test('終わった試合と終わっていない試合が混ざる対戦は「試合中」になり、数字は終わった試合だけを数える', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'done', [21, 10]),
          match('b', 'live', [8, 6], { orderInMatchup: 2 }),
          match('c', 'waiting', null, { orderInMatchup: 3 }),
        ]),
      ])
    );

    expect(view.leagueCards[0]).toMatchObject({ status: 'live', gamesWonA: 1, gamesWonB: 0 });
  });

  test('1 試合が終わり、残りがまだの対戦も「試合中」になる（全部まだではないので）', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'done', [21, 10]),
          match('b', 'waiting', null, { orderInMatchup: 2 }),
        ]),
      ])
    );

    expect(view.leagueCards[0].status).toBe('live');
  });

  test('中の試合がまだ 1 つも登録されていない対戦は「未」になる', () => {
    const view = buildBracketView(input([leagueMatchup('m1', 'team-1', 'team-2', [])]));

    expect(view.leagueCards[0].status).toBe('waiting');
  });

  test('終わった対戦の勝ち試合数が同じなら、そのマスの数字は同数になる（画面が「△」を出す）', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'done', [21, 10]),
          match('b', 'done', [10, 21], { orderInMatchup: 2 }),
        ]),
      ])
    );

    expect(view.leagueCards[0]).toMatchObject({ status: 'done', gamesWonA: 1, gamesWonB: 1 });
  });

  test('対戦の相手のチームが決まっていない予選の対戦は、星取表のマスにしない', () => {
    const undecided: BracketViewMatchupRow = {
      ...leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'waiting', null)]),
      sideBTeamId: null,
      sideBSlotLabel: '未定',
    };

    const view = buildBracketView(input([undecided]));

    expect(view.leagueCards).toEqual([]);
  });
});

describe('対戦の詳細（中の試合ごと）', () => {
  const players = [
    { side: 'a', orderInPair: 2, name: '鈴木' },
    { side: 'a', orderInPair: 1, name: '佐藤' },
    { side: 'b', orderInPair: 1, name: '山田' },
    { side: 'b', orderInPair: 2, name: '田中' },
  ];

  test('試合ごとに、部・両ペアの名前（ペアの順）・ゲーム数・状態が入る', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'done', [21, 15], { players }),
          match('b', 'waiting', null, { orderInMatchup: 2, divisionId: 'div-2' }),
        ]),
      ])
    );

    const [first, second] = view.leagueCards[0].matches;
    expect(first).toMatchObject({
      id: 'a',
      classLabel: { name: '1部', colorNumber: 1 },
      status: 'done',
      teamAPlayers: ['佐藤', '鈴木'],
      teamBPlayers: ['山田', '田中'],
      gamesWonA: 1,
      gamesWonB: 0,
    });
    expect(second).toMatchObject({
      id: 'b',
      classLabel: { name: '2部', colorNumber: 2 },
      status: 'waiting',
      teamAPlayers: [],
      teamBPlayers: [],
    });
    expect(second.gamesWonA).toBeUndefined();
  });

  test('試合は order_in_matchup の順に並ぶ', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('late', 'waiting', null, { orderInMatchup: 3 }),
          match('early', 'waiting', null, { orderInMatchup: 1 }),
        ]),
      ])
    );

    expect(view.leagueCards[0].matches.map((m) => m.id)).toEqual(['early', 'late']);
  });

  test('部の色は部の名前ではなく並び順で決まる（class-labels.ts の決めごと）', () => {
    const view = buildBracketView(
      input(
        [leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'waiting', null)])],
        // 並び順の最初の部が「A級」でも、色は 1 番
        { divisions: [{ id: 'div-1', name: 'A級', sortOrder: 5 }] }
      )
    );

    expect(view.leagueCards[0].matches[0].classLabel).toEqual({ name: 'A級', colorNumber: 1 });
  });

  test('部が見つからない試合は「部不明」になる（別の部に見せない）', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          match('a', 'waiting', null, { divisionId: 'div-unknown' }),
        ]),
      ])
    );

    expect(view.leagueCards[0].matches[0].classLabel.name).toBe('部不明');
  });
});

describe('順位表', () => {
  test('buildStandings の結果どおりに並び、チーム番号と 3 つの数が入る', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'done', [10, 21])]),
        leagueMatchup('m2', 'team-3', 'team-4', [match('b', 'done', [21, 19])], 20),
        leagueMatchup('m3', 'team-2', 'team-3', [match('c', 'done', [21, 5])], 30),
      ])
    );

    expect(
      view.standings!.map((row) => [
        row.rank,
        row.teamNumber,
        row.stageWins,
        row.matchWins,
        row.totalPoints,
      ])
    ).toEqual([
      [1, 2, 2, 2, 42],
      [2, 3, 1, 1, 26],
      [3, 4, 0, 0, 19],
      [4, 1, 0, 0, 10],
    ]);
  });

  test('①の段の名前が入る（並びがいちばん後ろの総当たりの段）', () => {
    const battle = {
      ...leagueMatchup('t1', 'team-1', 'team-2', [match('b', 'done', [15, 3])]),
      stageId: 'stage-battle',
      stageSortOrder: 15,
    };
    const view = buildBracketView(
      input([leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'done', [15, 3])]), battle])
    );

    expect(view.standingsStageName).toBe('stage-battle');
    expect(view.standings!.find((row) => row.teamNumber === 1)).toMatchObject({
      stageWins: 1,
      matchWins: 2,
    });
  });

  test('総当たりの段すべての試合が終わって初めて、順位が確定した印が付く', () => {
    const warmup = leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'done', [15, 3])]);
    const battle = (status: 'live' | 'done') => ({
      ...leagueMatchup('t1', 'team-1', 'team-2', [match('b', status, [15, 3])]),
      stageId: 'stage-battle',
      stageSortOrder: 15,
    });

    expect(buildBracketView(input([])).standingsFinal).toBe(false);
    expect(buildBracketView(input([warmup, battle('live')])).standingsFinal).toBe(false);
    expect(buildBracketView(input([warmup, battle('done')])).standingsFinal).toBe(true);
  });

  test('同率のチームは同じ順位になる', () => {
    const view = buildBracketView(input([]));

    expect(view.standings!.map((row) => row.rank)).toEqual([1, 1, 1, 1]);
  });

  test('決勝トーナメントの対戦が終わっていても、順位表の数字も並びも変わらない（#62）', () => {
    const league = [
      leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'done', [21, 10])]),
      leagueMatchup('m2', 'team-3', 'team-4', [match('b', 'done', [21, 19])], 20),
    ];
    // 予選で負けた team-2 が決勝で勝つ（数えてしまうと順位が入れ替わる）
    const knockout: BracketViewMatchupRow = {
      id: 'k1',
      stageId: 'stage-ko',
      stageFormat: 'knockout',
      stageSortOrder: 20,
      roundName: '決勝',
      sortOrder: 30,
      sideATeamId: 'team-2',
      sideBTeamId: 'team-1',
      sideASlotLabel: null,
      sideBSlotLabel: null,
      matches: [match('k', 'done', [21, 0], { maxGameCount: 3 })],
    };

    const without = buildBracketView(input(league));
    const withKnockout = buildBracketView(input([...league, knockout]));

    expect(withKnockout.standings).toEqual(without.standings);
    expect(withKnockout.standingsStageName).toBe('予選リーグ');
    // 決勝の対戦は星取表のマスにもならない
    expect(withKnockout.leagueCards).toEqual(without.leagueCards);
  });
});

/** 仕様: docs/specs/2026-12-30-fifth-rules.md（PR 2） */
describe('順位の公開前', () => {
  const matchups = [
    leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'done', [21, 10])]),
    leagueMatchup(
      'm2',
      'team-3',
      'team-4',
      [match('b', 'done', [21, 19]), match('c', 'live', [3, 1], { orderInMatchup: 2 })],
      20
    ),
  ];
  const hidden = () =>
    buildBracketView(input(matchups, { myTeamId: 'team-3' }), { hideTotals: true });

  test('順位も、対戦ごとの勝ち数も、組み立てる時点で入れない', () => {
    const view = hidden();

    expect(view.standings).toBeNull();
    for (const card of view.leagueCards) {
      expect(card).not.toHaveProperty('gamesWonA');
      expect(card).not.toHaveProperty('gamesWonB');
    }
    expect(JSON.stringify(view)).not.toMatch(/stageWins|matchWins|totalPoints/);
  });

  test('対戦の状態、1 試合ごとの点と勝ち、自分のチームは残る', () => {
    const view = hidden();

    expect(view.leagueCards.map((card) => card.status)).toEqual(['done', 'live']);
    expect(view.leagueCards[0].matches[0]).toMatchObject({
      gamesWonA: 1,
      gamesWonB: 0,
      winner: 'A',
    });
    expect(view.selfTeamNumber).toBe(3);
  });

  test('トーナメントの勝ち上がり表は今までどおり', () => {
    const knockout = ['s1', 's2', 'f', 't'].map((id, index): BracketViewMatchupRow => ({
      ...leagueMatchup(id, 'team-1', 'team-2', [match(`${id}-m`, 'done', [21, 3])], index),
      stageId: 'stage-ko',
      stageFormat: 'knockout',
      stageSortOrder: 20,
    }));
    const all = input([...matchups, ...knockout]);

    expect(buildBracketView(all, { hideTotals: true }).koBracket).toEqual(
      buildBracketView(all).koBracket
    );
  });
});

describe('自分のチームの印', () => {
  const matchups = [leagueMatchup('m1', 'team-1', 'team-2', [match('a', 'done', [21, 10])])];

  test('選手として入った人のチームの行にだけ isSelf が付く', () => {
    const view = buildBracketView(input(matchups, { myTeamId: 'team-3' }));

    expect(view.standings!.filter((row) => row.isSelf).map((row) => row.teamNumber)).toEqual([3]);
    expect(view.selfTeamNumber).toBe(3);
  });

  test('観戦者（myTeamId が null）にはどの行にも付かない', () => {
    const view = buildBracketView(input(matchups, { myTeamId: null }));

    expect(view.standings!.some((row) => row.isSelf)).toBe(false);
    expect(view.selfTeamNumber).toBeNull();
  });
});

describe('そのほか', () => {
  test('チームは sort_order の順に並ぶ（星取表の行・列の順）', () => {
    const view = buildBracketView(input([], { teams: [...TEAMS].reverse() }));

    expect(view.teams).toEqual([
      { number: 1, name: '愛知南' },
      { number: 2, name: '愛知中央' },
      { number: 3, name: '愛知北' },
      { number: 4, name: '愛知西' },
    ]);
  });

  test('予選の対戦が 1 つも無ければ hasLeagueMatchups は false', () => {
    expect(buildBracketView(input([])).hasLeagueMatchups).toBe(false);
    expect(
      buildBracketView(input([leagueMatchup('m1', 'team-1', 'team-2', [])])).hasLeagueMatchups
    ).toBe(true);
  });

  test('読む上限を超えていたら truncated がそのまま伝わる', () => {
    expect(buildBracketView(input([], { truncated: true })).truncated).toBe(true);
    expect(buildBracketView(input([], { truncated: false })).truncated).toBe(false);
  });
});

/**
 * 決勝トーナメント（勝ち上がり表）。
 *
 * どの対戦が準決勝・決勝・3位決定戦かは、回戦の呼び方（round_name）ではなく
 * 決勝の段の対戦を sort_order の順に並べた位置で決める（1・2 番目 = 準決勝、3 番目 = 決勝、
 * 4 番目 = 3位決定戦）。仕様の「決勝の見分け方」を参照。
 */
describe('決勝トーナメント（勝ち上がり表）', () => {
  /** 決勝の段の対戦。回戦の呼び方は大会ごとに違うので、わざと見分けのつかない名前にしておく。 */
  function knockoutMatchup(
    id: string,
    sortOrder: number,
    overrides: Partial<BracketViewMatchupRow> = {}
  ): BracketViewMatchupRow {
    return {
      id,
      stageId: 'stage-ko',
      stageFormat: 'knockout',
      stageSortOrder: 20,
      roundName: `呼び方${id}`,
      sortOrder,
      sideATeamId: null,
      sideBTeamId: null,
      sideASlotLabel: '空枠A',
      sideBSlotLabel: '空枠B',
      matches: [],
      ...overrides,
    };
  }

  const leagueUnfinished = leagueMatchup('l1', 'team-1', 'team-2', [match('l1a', 'waiting', null)]);

  function fourKnockoutMatchups(
    overrides: Partial<Record<'s1' | 's2' | 'final' | 'third', Partial<BracketViewMatchupRow>>> = {}
  ) {
    return [
      knockoutMatchup('s1', 10, overrides.s1),
      knockoutMatchup('s2', 20, overrides.s2),
      knockoutMatchup('final', 30, overrides.final),
      knockoutMatchup('third', 40, overrides.third),
    ];
  }

  function readyKo(matchups: BracketViewMatchupRow[], overrides: Partial<BracketViewInput> = {}) {
    const view = buildBracketView(input([leagueUnfinished, ...matchups], overrides));
    if (view.koBracket.kind !== 'ready') throw new Error(`ready ではない: ${view.koBracket.kind}`);
    return view.koBracket.data;
  }

  test('決勝の段の対戦を sort_order の順に並べ、準決勝2つ・決勝・3位決定戦に割り当てる', () => {
    // 並びを入れ替えて渡しても、sort_order どおりに割り当たる
    const shuffled = [...fourKnockoutMatchups()].reverse();

    const ko = readyKo(shuffled);

    expect(ko.semifinals.map((m) => m.id)).toEqual(['s1', 's2']);
    expect(ko.final.id).toBe('final');
    expect(ko.thirdPlace.id).toBe('third');
  });

  test('回戦の呼び方（round_name）が何であっても、並びだけで割り当たる（名前に頼らない）', () => {
    const named = fourKnockoutMatchups({
      s1: { roundName: '3位決定戦' },
      s2: { roundName: '決勝' },
      final: { roundName: '準決勝1' },
      third: { roundName: 'Semi Final' },
    });

    const ko = readyKo(named);

    expect(ko.semifinals.map((m) => m.id)).toEqual(['s1', 's2']);
    expect(ko.final.id).toBe('final');
    expect(ko.thirdPlace.id).toBe('third');
  });

  test('チームが入っている枠はチーム名（チーム番号つき）、空の枠は空枠の名前（薄字）になる', () => {
    const ko = readyKo(
      fourKnockoutMatchups({
        s1: { sideATeamId: 'team-1', sideASlotLabel: null, sideBSlotLabel: '予選4位' },
      })
    );

    expect(ko.semifinals[0].slotA).toEqual({ label: '愛知南', isDecided: true, teamNumber: 1 });
    expect(ko.semifinals[0].slotB).toEqual({ label: '予選4位', isDecided: false });
  });

  test('チームが入っていれば、空枠の名前が残っていてもチーム名のほうを出す', () => {
    const ko = readyKo(
      fourKnockoutMatchups({ s1: { sideATeamId: 'team-2', sideASlotLabel: '予選1位' } })
    );

    expect(ko.semifinals[0].slotA).toMatchObject({ label: '愛知中央', isDecided: true });
  });

  test('チームも空枠の名前も無い枠は「未定」と出る', () => {
    const ko = readyKo(fourKnockoutMatchups({ s1: { sideASlotLabel: null } }));

    expect(ko.semifinals[0].slotA).toEqual({ label: '未定', isDecided: false });
  });

  test('対戦の状態と数字が、中の試合どおりに出る（終了・試合中・未）', () => {
    const ko = readyKo(
      fourKnockoutMatchups({
        s1: {
          matches: [
            match('k1', 'done', [21, 10], { maxGameCount: 3 }),
            match('k2', 'done', [21, 15], { maxGameCount: 3, orderInMatchup: 2 }),
          ],
        },
        s2: {
          matches: [
            match('k3', 'done', [10, 21], { maxGameCount: 3 }),
            match('k4', 'live', [3, 2], { maxGameCount: 3, orderInMatchup: 2 }),
          ],
        },
      })
    );

    expect(ko.semifinals[0]).toMatchObject({ status: 'done', scoreA: 2, scoreB: 0 });
    expect(ko.semifinals[1]).toMatchObject({ status: 'live', scoreA: 0, scoreB: 1 });
    expect(ko.final.status).toBe('waiting');
    expect(ko.final.scoreA).toBeUndefined();
    expect(ko.final.scoreB).toBeUndefined();
  });

  describe('優勝', () => {
    const finalDoneWonByB = {
      sideATeamId: 'team-1',
      sideBTeamId: 'team-2',
      matches: [match('f1', 'done', [10, 21], { maxGameCount: 3 })],
    };

    test('決勝の対戦が終わって勝ちが決まれば、勝ったチームの名前が入る', () => {
      const ko = readyKo(fourKnockoutMatchups({ final: finalDoneWonByB }));

      expect(ko.champion).toEqual({ decided: true, teamName: '愛知中央' });
    });

    test('決勝が棄権で終わっても、優勝は相手側のチームになる', () => {
      const ko = readyKo(
        fourKnockoutMatchups({
          final: {
            sideATeamId: 'team-1',
            sideBTeamId: 'team-2',
            matches: [match('f1', 'done', [21, 10], { maxGameCount: 3, ending: 'retired_side_a' })],
          },
        })
      );

      expect(ko.champion).toEqual({ decided: true, teamName: '愛知中央' });
    });

    test('決勝の対戦が終わっていなければ、優勝は決まっていない', () => {
      const ko = readyKo(
        fourKnockoutMatchups({
          final: {
            ...finalDoneWonByB,
            matches: [
              match('f1', 'done', [10, 21], { maxGameCount: 3 }),
              match('f2', 'live', [5, 3], { maxGameCount: 3, orderInMatchup: 2 }),
            ],
          },
        })
      );

      expect(ko.champion).toEqual({ decided: false });
    });

    test('決勝の対戦が引き分けなら、優勝は決まっていない', () => {
      const ko = readyKo(
        fourKnockoutMatchups({
          final: {
            ...finalDoneWonByB,
            matches: [
              match('f1', 'done', [21, 10], { maxGameCount: 3 }),
              match('f2', 'done', [10, 21], { maxGameCount: 3, orderInMatchup: 2 }),
            ],
          },
        })
      );

      expect(ko.champion).toEqual({ decided: false });
    });

    test('勝った側にまだチームが入っていなければ、名前が出せないので優勝は決まっていない', () => {
      const ko = readyKo(
        fourKnockoutMatchups({
          final: {
            sideATeamId: 'team-1',
            sideBTeamId: null,
            sideBSlotLabel: '準決勝2 勝者',
            matches: [match('f1', 'done', [10, 21], { maxGameCount: 3 })],
          },
        })
      );

      expect(ko.champion).toEqual({ decided: false });
    });

    test('3位決定戦が終わっていても、優勝は決勝だけで決まる', () => {
      const ko = readyKo(
        fourKnockoutMatchups({
          third: {
            sideATeamId: 'team-3',
            sideBTeamId: 'team-4',
            matches: [match('t1', 'done', [21, 10], { maxGameCount: 3 })],
          },
        })
      );

      expect(ko.champion).toEqual({ decided: false });
    });
  });

  describe('予選リーグが終わったか（注記「組み合わせは予選リーグ終了後に確定します」を出すか）', () => {
    test('予選の対戦のどれかに終わっていない試合が残っていれば、終わっていない', () => {
      expect(readyKo(fourKnockoutMatchups()).leagueFinished).toBe(false);
    });

    test('予選の試合が全部終わっていれば、終わっている', () => {
      const finished = leagueMatchup('l1', 'team-1', 'team-2', [match('l1a', 'done', [21, 10])]);

      const view = buildBracketView(input([finished, ...fourKnockoutMatchups()]));

      expect(view.koBracket).toMatchObject({ kind: 'ready', data: { leagueFinished: true } });
    });

    test('決勝の試合の進み具合は、予選が終わったかに関わらない', () => {
      const finished = leagueMatchup('l1', 'team-1', 'team-2', [match('l1a', 'done', [21, 10])]);
      const knockoutWaiting = fourKnockoutMatchups({
        s1: { matches: [match('k1', 'waiting', null, { maxGameCount: 3 })] },
      });

      const view = buildBracketView(input([finished, ...knockoutWaiting]));

      expect(view.koBracket).toMatchObject({ kind: 'ready', data: { leagueFinished: true } });
    });
  });

  describe('決勝の段の対戦が 4 つでないとき', () => {
    test('1 つも無ければ「まだ登録されていない」になる', () => {
      const view = buildBracketView(input([leagueUnfinished]));

      expect(view.koBracket).toEqual({ kind: 'not-registered' });
    });

    test.each([1, 2, 3, 5])(
      '%i つだと、どれが決勝か決められないので想定外の形になる（件数が入る）',
      (count) => {
        const knockouts = fourKnockoutMatchups().concat([knockoutMatchup('extra', 50)]);

        const view = buildBracketView(input([leagueUnfinished, ...knockouts.slice(0, count)]));

        expect(view.koBracket).toEqual({ kind: 'unexpected-shape', matchupCount: count });
      }
    );

    test.each([
      ['準決勝2 と決勝', { final: { sortOrder: 20 } }],
      ['決勝と3位決定戦', { third: { sortOrder: 30 } }],
    ] as const)(
      '4 つでも並び順（sort_order）が重なっていると（%s）、どれが決勝か決められないので並べない',
      (_label, overrides) => {
        const view = buildBracketView(
          input([leagueUnfinished, ...fourKnockoutMatchups(overrides)])
        );

        expect(view.koBracket).toEqual({ kind: 'duplicate-sort-order' });
      }
    );

    test('予選の対戦は決勝の対戦の数に入らない', () => {
      const view = buildBracketView(
        input([
          leagueUnfinished,
          leagueMatchup('l2', 'team-3', 'team-4', [], 20),
          ...fourKnockoutMatchups(),
        ])
      );

      expect(view.koBracket.kind).toBe('ready');
    });
  });
});

describe('棄権で終わった試合（点数に関係なく相手の勝ち）', () => {
  // team-1（A）が点数では 21-10 で勝っているが、A 側が棄権した試合
  const retiredByA = () => match('a', 'done', [21, 10], { ending: 'retired_side_a' });

  test('試合ごとの勝ちは相手側になり、棄権した側が分かる。ゲーム数は点数のまま', () => {
    const view = buildBracketView(
      input([
        leagueMatchup('m1', 'team-1', 'team-2', [
          retiredByA(),
          match('b', 'done', [21, 10], { orderInMatchup: 2 }),
        ]),
      ])
    );

    const [retired, normal] = view.leagueCards[0].matches;
    expect(retired).toMatchObject({ winner: 'B', retiredSide: 'A', gamesWonA: 1, gamesWonB: 0 });
    expect(normal).toMatchObject({ winner: 'A' });
    expect(normal.retiredSide).toBeUndefined();
  });

  test('対戦の勝ち試合数・順位表の勝ち負けも、相手の勝ちでそろう', () => {
    const view = buildBracketView(input([leagueMatchup('m1', 'team-1', 'team-2', [retiredByA()])]));

    expect(view.leagueCards[0]).toMatchObject({ gamesWonA: 0, gamesWonB: 1 });
    const rowOf = (teamNumber: number) => view.standings!.find((r) => r.teamNumber === teamNumber)!;
    expect([rowOf(1).stageWins, rowOf(1).matchWins]).toEqual([0, 0]);
    expect([rowOf(2).stageWins, rowOf(2).matchWins]).toEqual([1, 1]);
    // 総得点は入っている点のまま
    expect([rowOf(1).totalPoints, rowOf(2).totalPoints]).toEqual([21, 10]);
  });
});

describe('段ごとの対戦表（仕様 2026-12-30-fifth-rules.md）', () => {
  const WARMUP = { id: 'warmup', name: '前哨戦', format: 'league', sortOrder: 10 };
  const TEAM_BATTLE = { id: 'battle', name: '団体戦', format: 'league', sortOrder: 20 };

  function inStage(
    stage: typeof WARMUP,
    id: string,
    matches: BracketViewMatchRow[]
  ): BracketViewMatchupRow {
    return {
      ...leagueMatchup(id, 'team-1', 'team-2', matches),
      stageId: stage.id,
      stageSortOrder: stage.sortOrder,
    };
  }

  test('総当たりの段が 2 つあると、段が 2 つ返り、同じ 2 チームの対戦はそれぞれの段に分かれる', () => {
    const view = buildBracketView(
      input(
        [
          inStage(WARMUP, 'w1', [match('a', 'done', [15, 3])]),
          inStage(TEAM_BATTLE, 't1', [match('b', 'waiting', null)]),
        ],
        { stages: [TEAM_BATTLE, WARMUP] }
      )
    );

    expect(view.stages).toEqual([
      { id: 'warmup', name: '前哨戦', format: 'league', finishedCount: 1, totalCount: 1 },
      { id: 'battle', name: '団体戦', format: 'league', finishedCount: 0, totalCount: 1 },
    ]);
    expect(view.leagueCards.map((card) => [card.stageId, card.id])).toEqual([
      ['warmup', 'w1'],
      ['battle', 't1'],
    ]);
  });

  test('いまの段は、始まっている試合がある段のうち、いちばん後ろ', () => {
    const current = (first: 'done' | 'waiting', second: 'live' | 'waiting') =>
      buildBracketView(
        input(
          [
            inStage(WARMUP, 'w1', [match('a', first, null)]),
            inStage(TEAM_BATTLE, 't1', [match('b', second, null)]),
          ],
          { stages: [WARMUP, TEAM_BATTLE] }
        )
      ).currentStageId;

    expect(current('done', 'live')).toBe('battle');
    expect(current('done', 'waiting')).toBe('warmup');
    // どこも始まっていなければ最初の段
    expect(current('waiting', 'waiting')).toBe('warmup');
  });

  test('対戦が 0 件の段もタブに出る（0/0）。段の名前が同じでも、対戦は id で分かれる', () => {
    const sameName = { ...TEAM_BATTLE, name: WARMUP.name };
    const view = buildBracketView(
      input([inStage(WARMUP, 'w1', [match('a', 'live', null)])], { stages: [WARMUP, sameName] })
    );

    expect(view.stages.map((stage) => [stage.id, stage.name, stage.totalCount])).toEqual([
      ['warmup', '前哨戦', 1],
      ['battle', '前哨戦', 0],
    ]);
    expect(view.currentStageId).toBe('warmup');
  });

  test('段が 0 件なら、いまの段は無し', () => {
    const view = buildBracketView(input([], { stages: [] }));

    expect(view.stages).toEqual([]);
    expect(view.currentStageId).toBeNull();
  });
});
