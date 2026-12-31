import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildCompetitionPlan, parseCsv } from '../scripts/lib/competition-csv.mjs';
import { convertFifthDrawSheet } from '../scripts/lib/fifth-sheet.mjs';

/**
 * 第 5 回の運営シート「対戦表(5試合)」から、取り込み用の 3 枚を作る。
 * 仕様: docs/specs/2026-12-31-fifth-sheet-to-csv.md
 *
 * 見本は運営シートを 2026-12-31 に読んだもの。メンバー表がまだ「中日本A1」の仮の名前だけで、
 * 本物の名前は入っていない（本物の名簿はこのリポジトリに入れない）。
 */

const grid: string[][] = JSON.parse(readFileSync('tests/fixtures/fifth-draw-sheet.json', 'utf8'));

const TEAMS = [
  { name: '中日本A', number: 1 },
  { name: '中日本B', number: 2 },
  { name: '東日本', number: 3 },
  { name: '西日本', number: 4 },
];

const competition = {
  name: '第５回愛知エリア対抗バド大会',
  heldOn: '2027-01-22',
  hallName: '見本の体育館',
  hallCourtCount: 10,
  courtCount: 10,
  teams: TEAMS,
  divisions: ['1部', '2部', '3部'],
  stages: [
    { name: '前哨戦', format: 'league' },
    { name: '団体戦', format: 'league' },
  ],
  gameCounts: ['前哨戦', '団体戦'].flatMap((stage) =>
    ['1部', '2部', '3部'].map((division) => ({
      stage,
      division,
      count: stage === '前哨戦' ? 1 : 3,
    }))
  ),
};

/** 名簿。チームごとに 18 人。名前は「東日本の5人目」なら「東日本さん5」 */
const roster = TEAMS.flatMap((team, teamIndex) =>
  Array.from({ length: 18 }, (_, index) => ({
    playerNumber: (teamIndex + 1) * 100 + index + 1,
    name: `${team.name}さん${index + 1}`,
    team: team.name,
    levelComment: index === 0 ? '週 1 回' : '',
    enthusiasm: '',
  }))
);

/** 仮の割り当てで作る（シートの「中日本A3」= 中日本A の名簿の 3 人目） */
const converted = () => convertFifthDrawSheet({ grid, competition, roster, placeholder: true });

/** 試合.csv を「見出し → 値」の行にする */
function matchRows(csv: string) {
  const [header, ...rows] = parseCsv(csv).rows.map((row) => row.cells);
  return rows.map((cells) => Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ''])));
}

function convertedFiles() {
  const result = converted();
  expect(result.problems).toEqual([]);
  if (!result.files) throw new Error('files が無い');
  return result.files;
}

describe('第 5 回の対戦表を取り込み用に変える', () => {
  test('前哨戦 36 試合・団体戦 54 試合ができる', () => {
    const rows = matchRows(convertedFiles()['試合.csv']);
    expect(rows.filter((row) => row['段'] === '前哨戦')).toHaveLength(36);
    expect(rows.filter((row) => row['段'] === '団体戦')).toHaveLength(54);
  });

  test('作った 3 枚は、取り込みの検査をそのまま通る', () => {
    const files = convertedFiles();
    const plan = buildCompetitionPlan({
      competitionCsv: files['大会.csv'],
      playersCsv: files['選手.csv'],
      matchesCsv: files['試合.csv'],
    });
    expect(plan.problems).toEqual([]);
  });

  test('前哨戦の 1 回目・A コートは 中日本A2・A3 対 東2・3、審判は先に書いた人が主審', () => {
    const rows = matchRows(convertedFiles()['試合.csv']);
    const first = rows.find(
      (row) => row['段'] === '前哨戦' && row['コート'] === 'A' && row['コートの中の順番'] === '1'
    );
    expect(first).toMatchObject({
      チームA: '中日本A',
      チームB: '東日本',
      部: '1部',
      A1: '102',
      A2: '103',
      B1: '302',
      B2: '303',
      主審: '106', // 中日本A6
      線審: '301', // 東1
    });
  });

  test('前哨戦は同じ 2 チームの試合が 1 つの対戦にまとまり、対戦は 6 つ', () => {
    const rows = matchRows(convertedFiles()['試合.csv']).filter((row) => row['段'] === '前哨戦');
    const matchups = new Set(
      rows.map((row) => `${row['対戦']}|${row['チームA']}|${row['チームB']}`)
    );
    expect(matchups.size).toBe(6);
  });

  test('シートで「東 対 中日本B」と逆向きに書いた試合も、チームの番号の小さいほうが A 側になる', () => {
    const rows = matchRows(convertedFiles()['試合.csv']).filter((row) => row['段'] === '前哨戦');
    for (const row of rows) {
      const a = TEAMS.find((team) => team.name === row['チームA'])!;
      const b = TEAMS.find((team) => team.name === row['チームB'])!;
      expect(a.number).toBeLessThan(b.number);
    }
  });

  test('団体戦 1回戦① の 1部 大将は 中日本A1・A4 対 東1・4、2 巡目なのでコートの中の順番は 6', () => {
    const rows = matchRows(convertedFiles()['試合.csv']);
    const row = rows.find(
      (r) =>
        r['段'] === '団体戦' && r['対戦'] === '1回戦①' && r['部'] === '1部' && r['コート'] === 'A'
    );
    expect(row).toMatchObject({
      チームA: '中日本A',
      チームB: '東日本',
      A1: '101',
      A2: '104',
      B1: '301',
      B2: '304',
      コートの中の順番: '6',
      主審: '313', // 主 東13（大将戦の審判）
      線審: '113', // 線 中日本A13
    });
  });

  test('団体戦の「コートの中の順番」は 1回戦 1巡目が 5、3回戦 2巡目が 10', () => {
    const rows = matchRows(convertedFiles()['試合.csv']).filter((row) => row['段'] === '団体戦');
    const orders = new Set(rows.map((row) => row['コートの中の順番']));
    expect([...orders].sort((a, b) => Number(a) - Number(b))).toEqual([
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
    const thirdRoundSecondTie = rows.filter((row) => row['対戦'] === '3回戦②');
    expect(
      thirdRoundSecondTie.map((row) => row['コート']).every((court) => 'FGHIJ'.includes(court))
    ).toBe(true);
  });

  test('1 人の試合数は、前哨戦 2・団体戦 3', () => {
    const rows = matchRows(convertedFiles()['試合.csv']);
    for (const [stage, expected] of [
      ['前哨戦', 2],
      ['団体戦', 3],
    ] as const) {
      const counts = new Map<string, number>();
      for (const row of rows.filter((r) => r['段'] === stage)) {
        for (const key of ['A1', 'A2', 'B1', 'B2'])
          counts.set(row[key], (counts.get(row[key]) ?? 0) + 1);
      }
      expect(counts.size).toBe(72);
      expect(new Set(counts.values())).toEqual(new Set([expected]));
    }
  });

  test('選手.csv はメンバー表の位置から部を入れ、名簿の順番と自己紹介をそのまま残す', () => {
    const [header, ...rows] = parseCsv(convertedFiles()['選手.csv']).rows.map((row) => row.cells);
    expect(header).toEqual(['選手番号', '名前', 'チーム', '部', 'レベル感', '意気込み']);
    expect(rows.map((row) => row[0])).toEqual(roster.map((player) => String(player.playerNumber)));
    expect(rows[0]).toEqual(['101', '中日本Aさん1', '中日本A', '1部', '週 1 回', '']);
    expect(rows[6][3]).toBe('2部'); // 中日本A7
    expect(rows[12][3]).toBe('3部'); // 中日本A13
  });

  test('メンバー表に本物の名前が入ったら、名簿の名前と突き合わせて番号を引く', () => {
    // 中日本A1 の欄に名簿の 5 人目の名前を入れる（シートの他の欄は数式で同じ名前になる）
    const renamed = grid.map((row) =>
      row.map((cell) => (cell === '中日本A1' ? '中日本Aさん5' : cell))
    );
    const swapped = renamed.map((row) =>
      row.map((cell) => (cell === '中日本A5' ? '中日本Aさん1' : cell))
    );
    const result = convertFifthDrawSheet({
      grid: swapped,
      competition,
      roster,
      placeholder: false,
    });
    // 他の人は「中日本A2」のままなので名簿に無く、止まる
    expect(result.files).toBeNull();
    expect(result.problems.some((problem) => problem.includes('「中日本A2」'))).toBe(true);
    expect(result.problems.some((problem) => problem.includes('中日本Aさん5'))).toBe(false);
  });

  test('全員の名前が名簿と合えば、仮の割り当てなしで作れる', () => {
    const byPlaceholder = new Map(
      TEAMS.flatMap((team) => {
        const label =
          team.name.replace('日本', '').length === 1 ? team.name.replace('日本', '') : team.name;
        return Array.from({ length: 18 }, (_, i) => [
          `${label}${i + 1}`,
          `${team.name}さん${i + 1}`,
        ]);
      })
    );
    const named = grid.map((row) =>
      row.map((cell) =>
        cell.replace(/(中日本[AB]|東|西)(\d+)/g, (whole) => byPlaceholder.get(whole) ?? whole)
      )
    );
    const result = convertFifthDrawSheet({ grid: named, competition, roster, placeholder: false });
    expect(result.problems).toEqual([]);
    const placeholderResult = converted();
    expect(result.files?.['試合.csv']).toBe(placeholderResult.files?.['試合.csv']);
  });

  test('名簿に無い名前は、どのチームの何番かを添えて日本語で止まる', () => {
    const result = convertFifthDrawSheet({ grid, competition, roster, placeholder: false });
    expect(result.files).toBeNull();
    expect(result.problems[0]).toMatch(
      /メンバー表の 中日本A の 1 番「中日本A1」が、名簿の 中日本A にいません/
    );
  });

  test('大会.csv はいまの大会の中身をそのまま書く', () => {
    const text = convertedFiles()['大会.csv'];
    expect(text).toContain('大会,第５回愛知エリア対抗バド大会,2027-01-22');
    expect(text).toContain('段,前哨戦,リーグ');
    expect(text).toContain('ゲーム数,団体戦/3部,3');
    expect(text).toContain('チーム,東日本,3');
  });
});
