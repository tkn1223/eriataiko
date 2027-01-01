import { describe, expect, test } from 'vitest';
import {
  buildMyPageView,
  type MyPageViewInput,
  type MyPageViewMatchRow,
} from '@/mock/usecases/build-my-page-view';

const ME = 'p-me';
const PARTNER = 'p-partner';
const OPPONENT_1 = 'p-opp-1';
const OPPONENT_2 = 'p-opp-2';

const DIVISIONS = [
  { id: 'div-1', name: '1部', sortOrder: 10 },
  { id: 'div-2', name: '2部', sortOrder: 20 },
  { id: 'div-3', name: '3部', sortOrder: 30 },
  { id: 'div-4', name: '4部', sortOrder: 40 },
];

function baseInput(overrides: Partial<MyPageViewInput> = {}): MyPageViewInput {
  return {
    myParticipantId: ME,
    profile: {
      name: 'さとう',
      teamNumber: 1,
      teamName: '愛知南',
      divisionId: 'div-1',
    },
    divisions: DIVISIONS,
    matches: [],
    refereeDuties: [],
    ...overrides,
  };
}

function doubles(overrides: Partial<MyPageViewMatchRow> = {}): MyPageViewMatchRow {
  return {
    matchId: 'match-1',
    status: 'done',
    ending: 'normal',
    maxGameCount: 1,
    courtNumber: 1,
    orderInCourt: 1,
    divisionId: 'div-1',
    roundName: '予選 1回戦',
    players: [
      { participantId: ME, side: 'a', orderInPair: 1, name: 'さとう', teamName: '愛知南' },
      { participantId: PARTNER, side: 'a', orderInPair: 2, name: 'すずき', teamName: '愛知南' },
      {
        participantId: OPPONENT_1,
        side: 'b',
        orderInPair: 1,
        name: 'わたなべ',
        teamName: '愛知中央',
      },
      {
        participantId: OPPONENT_2,
        side: 'b',
        orderInPair: 2,
        name: 'こばやし',
        teamName: '愛知中央',
      },
    ],
    gameScores: [{ gameNumber: 1, sideAScore: 15, sideBScore: 11 }],
    ...overrides,
  };
}

describe('buildMyPageView の部のラベル', () => {
  test('部の文字は divisions.name、色は divisions.sortOrder の小さい順の番号になる', () => {
    const view = buildMyPageView(baseInput());
    expect(view.profile.classLabel).toEqual({ name: '1部', colorNumber: 1 });

    const view2部 = buildMyPageView(
      baseInput({ profile: { ...baseInput().profile, divisionId: 'div-2' } })
    );
    expect(view2部.profile.classLabel).toEqual({ name: '2部', colorNumber: 2 });
  });

  test('部の名前を変えると画面の文字も変わり、色は並び順のまま', () => {
    const view = buildMyPageView(
      baseInput({
        divisions: [
          { id: 'div-1', name: '初級', sortOrder: 20 },
          { id: 'div-2', name: '上級', sortOrder: 10 },
        ],
      })
    );
    expect(view.profile.classLabel).toEqual({ name: '初級', colorNumber: 2 });
  });

  test('4 つ目の部は 4 番目の色になる（3 で止めない）', () => {
    const view = buildMyPageView(
      baseInput({ profile: { ...baseInput().profile, divisionId: 'div-4' } })
    );
    expect(view.profile.classLabel).toEqual({ name: '4部', colorNumber: 4 });
  });

  test('部が割り当てられていなければ null になる', () => {
    const view = buildMyPageView(
      baseInput({ profile: { ...baseInput().profile, divisionId: null } })
    );
    expect(view.profile.classLabel).toBeNull();
  });
});

describe('buildMyPageView のチーム色', () => {
  test('team_number をそのまま使う（折り返さない。色の決めごとは画面側の 1 か所）', () => {
    const view = buildMyPageView(baseInput({ profile: { ...baseInput().profile, teamNumber: 3 } }));
    expect(view.profile.teamNumber).toBe(3);
  });

  test('チーム無しは null になる', () => {
    const view = buildMyPageView(
      baseInput({ profile: { ...baseInput().profile, teamNumber: null, teamName: null } })
    );
    expect(view.profile.teamNumber).toBeNull();
    expect(view.profile.teamName).toBeNull();
  });
});

describe('buildMyPageView の試合の並び', () => {
  test('未実施は「◯試合目」の若い順、同じならコート番号の若い順に並び、終了は後ろに来る', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({ matchId: 'done-1', status: 'done' }),
          doubles({
            matchId: 'w-court2-order1',
            status: 'waiting',
            courtNumber: 2,
            orderInCourt: 1,
          }),
          doubles({
            matchId: 'w-court1-order2',
            status: 'waiting',
            courtNumber: 1,
            orderInCourt: 2,
          }),
          doubles({
            matchId: 'w-court1-order1',
            status: 'waiting',
            courtNumber: 1,
            orderInCourt: 1,
          }),
        ],
      })
    );

    expect(view.matches.map((m) => m.id)).toEqual([
      'w-court1-order1',
      'w-court2-order1',
      'w-court1-order2',
      'done-1',
    ]);
  });

  test('順番未定・コート未定の未実施試合は、それぞれ後ろに並ぶ', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({ matchId: 'no-order', status: 'waiting', courtNumber: 1, orderInCourt: null }),
          doubles({ matchId: 'no-court', status: 'waiting', courtNumber: null, orderInCourt: 2 }),
          doubles({ matchId: 'both', status: 'waiting', courtNumber: 1, orderInCourt: 2 }),
          doubles({ matchId: 'none', status: 'waiting', courtNumber: null, orderInCourt: null }),
        ],
      })
    );

    expect(view.matches.map((m) => m.id)).toEqual(['both', 'no-court', 'no-order', 'none']);
  });

  test('試合中の試合は matches に入らない（どこにも出さない）', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({ matchId: 'live-1', status: 'live' }),
          doubles({ matchId: 'w-1', status: 'waiting' }),
        ],
      })
    );

    expect(view.matches.map((m) => m.id)).toEqual(['w-1']);
  });

  // DB は行を返す順番を約束しない。ここで決めておかないと、同じ状態の試合の並びが
  // 開き直すたびに入れ替わって見える。
  test('終了した試合どうしも、読んだ順番によらず同じ並びになる', () => {
    const finished = [
      doubles({ matchId: 'done-b', status: 'done', courtNumber: 1, orderInCourt: 2 }),
      doubles({ matchId: 'done-a', status: 'done', courtNumber: 1, orderInCourt: 1 }),
      doubles({ matchId: 'done-c', status: 'done', courtNumber: 2, orderInCourt: 1 }),
    ];

    const view = buildMyPageView(baseInput({ matches: finished }));
    const reversed = buildMyPageView(baseInput({ matches: [...finished].reverse() }));

    expect(view.matches.map((m) => m.id)).toEqual(['done-a', 'done-c', 'done-b']);
    expect(reversed.matches.map((m) => m.id)).toEqual(view.matches.map((m) => m.id));
  });
});

describe('buildMyPageView のコート表示', () => {
  test('コート未定の未実施試合は courtNumber が null になる', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({ matchId: 'm1', status: 'waiting', courtNumber: null, orderInCourt: null }),
        ],
      })
    );

    expect(view.matches[0].courtNumber).toBeNull();
  });

  test('コートが決まっている未実施試合は courtNumber と orderInCourt が出る', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [doubles({ matchId: 'm1', status: 'waiting', courtNumber: 3, orderInCourt: 2 })],
      })
    );

    expect(view.matches[0].courtNumber).toBe(3);
    expect(view.matches[0].orderInCourt).toBe(2);
  });
});

describe('buildMyPageView のペアの相手', () => {
  test('同じ side のもう 1 人がペアの相手になる', () => {
    const view = buildMyPageView(baseInput({ matches: [doubles({ matchId: 'm1' })] }));
    expect(view.matches[0].partnerName).toBe('すずき');
  });

  test('同じ side に自分しかいなければシングルス（partnerName が無い）', () => {
    const singles = doubles({
      matchId: 'm1',
      players: [
        { participantId: ME, side: 'a', orderInPair: 1, name: 'さとう', teamName: '愛知南' },
        {
          participantId: OPPONENT_1,
          side: 'b',
          orderInPair: 1,
          name: 'わたなべ',
          teamName: '愛知中央',
        },
      ],
    });
    const view = buildMyPageView(baseInput({ matches: [singles] }));
    expect(view.matches[0].partnerName).toBeUndefined();
  });

  test('対戦相手の名前が出る', () => {
    const view = buildMyPageView(baseInput({ matches: [doubles({ matchId: 'm1' })] }));
    expect(view.matches[0].opponentNames).toEqual(['わたなべ', 'こばやし']);
  });

  test('試合の部・回戦が出る', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [doubles({ matchId: 'm1', divisionId: 'div-2', roundName: '予選 2回戦' })],
      })
    );
    expect(view.matches[0].classLabel).toEqual({ name: '2部', colorNumber: 2 });
    expect(view.matches[0].roundLabel).toBe('予選 2回戦');
  });
});

describe('buildMyPageView の試合カードの勝敗・得点', () => {
  test('終了した試合の勝敗印とゲーム数・得点が自分から見た形で出る', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({
            matchId: 'm1',
            status: 'done',
            maxGameCount: 1,
            gameScores: [{ gameNumber: 1, sideAScore: 15, sideBScore: 11 }],
          }),
        ],
      })
    );

    expect(view.matches[0]).toMatchObject({
      status: 'done',
      won: true,
      gamesWon: 1,
      gamesLost: 0,
      gameScores: [[15, 11]],
    });
  });

  test('自分が B 側の試合は、得点が B 側基準（自分の点、相手の点）で出る', () => {
    const bSide = doubles({
      matchId: 'm1',
      status: 'done',
      maxGameCount: 1,
      players: [
        {
          participantId: OPPONENT_1,
          side: 'a',
          orderInPair: 1,
          name: 'わたなべ',
          teamName: '愛知中央',
        },
        {
          participantId: OPPONENT_2,
          side: 'a',
          orderInPair: 2,
          name: 'こばやし',
          teamName: '愛知中央',
        },
        { participantId: ME, side: 'b', orderInPair: 1, name: 'さとう', teamName: '愛知南' },
        { participantId: PARTNER, side: 'b', orderInPair: 2, name: 'すずき', teamName: '愛知南' },
      ],
      gameScores: [{ gameNumber: 1, sideAScore: 11, sideBScore: 15 }],
    });
    const view = buildMyPageView(baseInput({ matches: [bSide] }));

    expect(view.matches[0]).toMatchObject({ won: true, gameScores: [[15, 11]] });
  });

  // 決勝で 1 ゲームだけ行って終了する試合は当日ふつうに起きる。**人が終了を押した時点で
  // 試合は終わっている**ので、ゲームを多く取ったほうの勝ちにする。
  // 結果LIVE（court-live-card.tsx）は #52 からこの数え方になっていて、
  // myページだけが取り残されていた。同じ試合に 2 つの答えが出ていた
  // （結果LIVE は ○ 勝ち、myページは ● 負け）。
  test('決勝で 1 ゲームだけ行って終了した試合は、取ったほうに ○ 勝ちが付く', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({
            matchId: 'm1',
            status: 'done',
            maxGameCount: 3,
            gameScores: [{ gameNumber: 1, sideAScore: 21, sideBScore: 15 }],
          }),
        ],
      })
    );

    expect(view.matches[0].won).toBe(true);
    expect(view.record).toEqual({ wins: 1, losses: 0, gamesWon: 1, gamesLost: 0, pointDiff: 6 });
  });

  test('未実施の試合には勝敗もゲーム数も付かない', () => {
    const view = buildMyPageView(
      baseInput({ matches: [doubles({ matchId: 'm1', status: 'waiting', gameScores: [] })] })
    );

    expect(view.matches[0].won).toBeUndefined();
    expect(view.matches[0].gamesWon).toBeUndefined();
    expect(view.matches[0].gameScores).toBeUndefined();
  });

  test('0 対 0 のゲームは各ゲームの得点に出さない', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({
            matchId: 'm1',
            status: 'done',
            maxGameCount: 3,
            gameScores: [
              { gameNumber: 1, sideAScore: 21, sideBScore: 17 },
              { gameNumber: 2, sideAScore: 0, sideBScore: 0 },
            ],
          }),
        ],
      })
    );

    expect(view.matches[0].gameScores).toEqual([[21, 17]]);
  });
});

describe('buildMyPageView は自分が出る試合だけを出す', () => {
  test('自分が出ていない試合は「今大会の試合」に並ばない', () => {
    const notMine = doubles({
      matchId: 'not-mine',
      players: [
        { participantId: PARTNER, side: 'a', orderInPair: 1, name: 'すずき', teamName: '愛知南' },
        {
          participantId: OPPONENT_1,
          side: 'b',
          orderInPair: 1,
          name: 'わたなべ',
          teamName: '愛知中央',
        },
      ],
    });
    const view = buildMyPageView(baseInput({ matches: [doubles({ matchId: 'mine' }), notMine] }));

    expect(view.matches.map((m) => m.id)).toEqual(['mine']);
  });

  test('自分が出ていない試合は成績にも入らない', () => {
    const notMine = doubles({
      matchId: 'not-mine',
      status: 'done',
      maxGameCount: 1,
      players: [
        { participantId: PARTNER, side: 'a', orderInPair: 1, name: 'すずき', teamName: '愛知南' },
        {
          participantId: OPPONENT_1,
          side: 'b',
          orderInPair: 1,
          name: 'わたなべ',
          teamName: '愛知中央',
        },
      ],
      gameScores: [{ gameNumber: 1, sideAScore: 21, sideBScore: 0 }],
    });
    const view = buildMyPageView(baseInput({ matches: [notMine] }));

    expect(view.record).toEqual({ wins: 0, losses: 0, gamesWon: 0, gamesLost: 0, pointDiff: 0 });
  });
});

describe('buildMyPageView の成績（終了した試合だけで計算する）', () => {
  test('進行中・未実施の試合は成績に混ぜない', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({
            matchId: 'done-1',
            status: 'done',
            maxGameCount: 1,
            gameScores: [{ gameNumber: 1, sideAScore: 15, sideBScore: 11 }],
          }),
          doubles({
            matchId: 'live-1',
            status: 'live',
            maxGameCount: 1,
            gameScores: [{ gameNumber: 1, sideAScore: 21, sideBScore: 0 }],
          }),
          doubles({ matchId: 'waiting-1', status: 'waiting', gameScores: [] }),
        ],
      })
    );

    expect(view.record).toEqual({ wins: 1, losses: 0, gamesWon: 1, gamesLost: 0, pointDiff: 4 });
  });

  test('試合が 1 件も無いときは 0勝0敗になる', () => {
    const view = buildMyPageView(baseInput({ matches: [] }));
    expect(view.record).toEqual({ wins: 0, losses: 0, gamesWon: 0, gamesLost: 0, pointDiff: 0 });
  });
});

describe('buildMyPageView と棄権（点数に関係なく相手の勝ち）', () => {
  // 自分（さとう・すずき = A 側）が 15-11 で点数では勝っている
  const row = (ending: string) =>
    doubles({
      matchId: 'm1',
      status: 'done',
      ending,
      gameScores: [{ gameNumber: 1, sideAScore: 15, sideBScore: 11 }],
    });

  test('自分の側が棄権した試合は、点数で勝っていても負け。棄権した側の名前が付く', () => {
    const view = buildMyPageView(baseInput({ matches: [row('retired_side_a')] }));

    expect(view.matches[0]).toMatchObject({
      won: false,
      gamesWon: 1,
      gamesLost: 0,
      retiredNames: ['さとう', 'すずき'],
    });
    expect(view.record).toMatchObject({ wins: 0, losses: 1, gamesWon: 1, gamesLost: 0 });
  });

  test('相手が棄権した試合は、勝ち。棄権した相手の名前が付く', () => {
    const view = buildMyPageView(baseInput({ matches: [row('retired_side_b')] }));

    expect(view.matches[0]).toMatchObject({ won: true, retiredNames: ['わたなべ', 'こばやし'] });
    expect(view.record).toMatchObject({ wins: 1, losses: 0 });
  });

  test('棄権の無い試合には retiredNames が付かない', () => {
    const view = buildMyPageView(baseInput({ matches: [row('normal')] }));

    expect(view.matches[0].retiredNames).toBeUndefined();
  });
});

describe('buildMyPageView の相手チーム名', () => {
  test('相手側のチーム名が入る（同じチームなら 1 つにまとめる）', () => {
    const view = buildMyPageView(baseInput({ matches: [doubles({ matchId: 'm1' })] }));
    expect(view.matches[0].opponentTeamName).toBe('愛知中央');
  });

  test('ペアのチームが違えば「・」でつなぐ', () => {
    const mixed = doubles({
      matchId: 'm1',
      players: [
        { participantId: ME, side: 'a', orderInPair: 1, name: 'さとう', teamName: '愛知南' },
        {
          participantId: OPPONENT_1,
          side: 'b',
          orderInPair: 1,
          name: 'わたなべ',
          teamName: '愛知中央',
        },
        {
          participantId: OPPONENT_2,
          side: 'b',
          orderInPair: 2,
          name: 'こばやし',
          teamName: '名古屋西',
        },
      ],
    });
    const view = buildMyPageView(baseInput({ matches: [mixed] }));
    expect(view.matches[0].opponentTeamName).toBe('愛知中央・名古屋西');
  });

  test('相手にチームが無ければ null', () => {
    const noTeam = doubles({
      matchId: 'm1',
      players: [
        { participantId: ME, side: 'a', orderInPair: 1, name: 'さとう', teamName: '愛知南' },
        { participantId: OPPONENT_1, side: 'b', orderInPair: 1, name: 'わたなべ', teamName: null },
      ],
    });
    const view = buildMyPageView(baseInput({ matches: [noTeam] }));
    expect(view.matches[0].opponentTeamName).toBeNull();
  });
});

describe('buildMyPageView の残り試合数', () => {
  test('試合中と未実施の数（終了は数えない）', () => {
    const view = buildMyPageView(
      baseInput({
        matches: [
          doubles({ matchId: 'd', status: 'done' }),
          doubles({ matchId: 'l', status: 'live' }),
          doubles({ matchId: 'w1', status: 'waiting' }),
          doubles({ matchId: 'w2', status: 'waiting' }),
        ],
      })
    );
    expect(view.remainingCount).toBe(3);
  });

  test('試合中だけが残っているときは 1。matches は空になる', () => {
    const view = buildMyPageView(
      baseInput({ matches: [doubles({ matchId: 'l', status: 'live' })] })
    );
    expect(view.remainingCount).toBe(1);
    expect(view.matches).toEqual([]);
  });

  test('全部終わっていれば 0', () => {
    const view = buildMyPageView(
      baseInput({ matches: [doubles({ matchId: 'd', status: 'done' })] })
    );
    expect(view.remainingCount).toBe(0);
  });
});

describe('審判の担当（仕様 2026-12-30-fifth-rules.md）', () => {
  const duty = (
    matchId: string,
    orderInCourt: number | null,
    courtNumber: number | null,
    status = 'waiting'
  ) => ({ matchId, role: 'umpire' as const, status, courtNumber, orderInCourt });

  test('終わっていない試合だけを、早い順（◯試合目 → コート）に並べる', () => {
    const view = buildMyPageView(
      baseInput({
        refereeDuties: [
          duty('later', 7, 1),
          duty('finished', 1, 1, 'done'),
          duty('b-court', 3, 2),
          duty('no-order', null, 1),
          duty('a-court', 3, 1, 'live'),
        ],
      })
    );

    expect(view.refereeDuties.map((d) => d.matchId)).toEqual([
      'a-court',
      'b-court',
      'later',
      'no-order',
    ]);
  });
});
