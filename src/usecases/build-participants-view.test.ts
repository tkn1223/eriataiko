import { describe, expect, test } from 'vitest';
import {
  buildParticipantsView,
  type ParticipantsViewInput,
} from '@/usecases/build-participants-view';

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1） */
const teams = [
  { id: 't2', teamNumber: 2, name: 'もみじ', sortOrder: 20 },
  { id: 't1', teamNumber: 1, name: 'あおぞら', sortOrder: 10 },
];
const divisions = [
  { id: 'd2', name: '2部', sortOrder: 20 },
  { id: 'd1', name: '1部', sortOrder: 10 },
];
function person(
  name: string,
  playerNumber: number,
  teamId: string | null,
  divisionId: string | null
) {
  return {
    id: `p-${name}`,
    name,
    playerNumber,
    teamId,
    divisionId,
    rosterOrder: null as number | null,
    levelComment: null as string | null,
    enthusiasm: null as string | null,
  };
}

function build(overrides: Partial<ParticipantsViewInput> = {}) {
  return buildParticipantsView({ teams, divisions, participants: [], ...overrides });
}

/** 読みやすい形（チーム名 → 部の名前 → 名前）にする。 */
function outline(view: ReturnType<typeof build>) {
  return view.groups.map((group) => [
    group.teamName,
    group.sections.map((section) => [section.divisionName, section.people.map((p) => p.name)]),
  ]);
}

describe('buildParticipantsView', () => {
  test('チーム → 部の順で名前が出る（中は選手番号順）', () => {
    const view = build({
      participants: [
        person('も1', 4, 't2', 'd1'),
        person('あ2部', 3, 't1', 'd2'),
        person('あ後', 2, 't1', 'd1'),
        person('あ先', 1, 't1', 'd1'),
      ],
    });

    expect(outline(view)).toEqual([
      [
        'あおぞら',
        [
          ['1部', ['あ先', 'あ後']],
          ['2部', ['あ2部']],
        ],
      ],
      ['もみじ', [['1部', ['も1']]]],
    ]);
    expect(view.total).toBe(4);
  });

  test('選手番号はブラウザへ渡す形に載らない', () => {
    const view = build({ participants: [person('あ', 123456, 't1', 'd1')] });

    expect(JSON.stringify(view)).not.toContain('123456');
    expect(JSON.stringify(view)).not.toContain('playerNumber');
  });

  test('チームも部も空の人は一覧に出ず、人数にも入らない', () => {
    const view = build({
      participants: [person('係', 1, null, null), person('あ', 2, 't1', 'd1')],
    });

    expect(view.total).toBe(1);
    expect(JSON.stringify(view)).not.toContain('係');
  });

  test('部だけ空の人はチームのカードの最後に「部未定」、チームだけ空の人は最後の「チーム未定」', () => {
    const view = build({
      participants: [
        person('部なし', 1, 't1', null),
        person('チームなし', 2, null, 'd1'),
        person('あ', 3, 't1', 'd2'),
        person('も', 4, 't2', 'd1'),
      ],
    });

    expect(outline(view)).toEqual([
      [
        'あおぞら',
        [
          ['2部', ['あ']],
          ['部未定', ['部なし']],
        ],
      ],
      ['もみじ', [['1部', ['も']]]],
      ['チーム未定', [['1部', ['チームなし']]]],
    ]);
    expect(view.total).toBe(4);
  });

  test('チーム分けの無い大会でも、部ごとに名前が出る', () => {
    const view = build({
      teams: [],
      participants: [person('に', 1, null, 'd2'), person('いち', 2, null, 'd1')],
    });

    expect(view.teams).toEqual([]);
    expect(outline(view)).toEqual([
      [
        null,
        [
          ['1部', ['いち']],
          ['2部', ['に']],
        ],
      ],
    ]);
  });

  test('1 人もいなければ、まとまりは無い', () => {
    expect(build().groups).toEqual([]);
    expect(build().total).toBe(0);
  });
});

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 3） */
describe('buildParticipantsView（部が決まる前・書いた順・自己紹介）', () => {
  const listed = (name: string, playerNumber: number, rosterOrder: number | null) => ({
    ...person(name, playerNumber, 't1', 'd1'),
    rosterOrder,
  });

  test('並びが選手.csv に書いた順になる（番号順ではない）', () => {
    const view = build({
      participants: [listed('三', 1, 3), listed('一', 3, 1), listed('二', 2, 2)],
    });

    expect(outline(view)).toEqual([['あおぞら', [['1部', ['一', '二', '三']]]]]);
  });

  test('書いた順が空の、前に取り込んだ大会は番号順', () => {
    const view = build({ participants: [listed('後', 2, null), listed('先', 1, null)] });

    expect(outline(view)).toEqual([['あおぞら', [['1部', ['先', '後']]]]]);
  });

  test('誰にも部が付いていないと、部の絞り込みの選択肢を返さない', () => {
    const view = build({
      participants: [person('あ', 1, 't1', null), person('係', 2, null, null)],
    });

    expect(view.divisions).toEqual([]);
  });

  test('1 人でも部が付いたら、部の選択肢を全部返す', () => {
    const view = build({
      participants: [person('あ', 1, 't1', null), person('い', 2, 't1', 'd1')],
    });

    expect(view.divisions.map((d) => d.name)).toEqual(['1部', '2部']);
  });

  test('レベル感と意気込みを人に付けて返す', () => {
    const view = build({
      participants: [{ ...person('あ', 1, 't1', 'd1'), levelComment: '週 1 回', enthusiasm: null }],
    });

    expect(view.groups[0].sections[0].people[0]).toEqual({
      id: 'p-あ',
      name: 'あ',
      levelComment: '週 1 回',
      enthusiasm: null,
    });
  });
});
