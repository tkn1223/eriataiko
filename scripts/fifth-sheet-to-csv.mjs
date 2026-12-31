// 第 5 回の運営シート「対戦表(5試合)」タブの CSV から、取り込み用の 3 枚を作る。
// **データベースは読むだけ。** 書き込みは、できた 3 枚を import-competition.mjs で取り込むとき。
//
// 使い方:
//   node --env-file=.env.local scripts/fifth-sheet-to-csv.mjs <対戦表.csv> <出力フォルダ> [--仮の割り当て]
//
// - <対戦表.csv>: 運営シートで「対戦表(5試合)」タブを開き、ファイル → ダウンロード → CSV
// - いまの大会（「いまの大会」の印が付いた 1 件）の名前・会場・チーム・部・段・ゲーム数と、
//   参加者の名簿（番号・名前・自己紹介・並び順）をデータベースから読んで、そのまま書き写す
// - --仮の割り当て: メンバー表が「中日本A1」の仮の名前のままのときに、
//   「中日本A の 1 番 = 名簿の 中日本A の 1 人目」として作る（手元で試すため。本番に入れない）
//
// 仕様: docs/specs/2026-12-31-fifth-sheet-to-csv.md / 説明: docs/import.md
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from './lib/competition-csv.mjs';
import { convertFifthDrawSheet } from './lib/fifth-sheet.mjs';
import { createAdminClientFromEnv } from './lib/import-competition-db.mjs';

const args = process.argv.slice(2);
const placeholder = args.includes('--仮の割り当て');
const [sheetPath, outDir] = args.filter((arg) => !arg.startsWith('--'));
if (!sheetPath || !outDir) {
  console.error(
    '使い方: node --env-file=.env.local scripts/fifth-sheet-to-csv.mjs <対戦表.csv> <出力フォルダ> [--仮の割り当て]'
  );
  process.exit(1);
}

let client;
try {
  client = createAdminClientFromEnv(process.env);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const { url, db } = client;
console.log(`読む先: ${url}\n`);

/** @template T @param {{ data: T | null, error: { message: string } | null }} result @param {string} what */
function must(result, what) {
  if (result.error) throw new Error(`${what}が読めませんでした: ${result.error.message}`);
  return /** @type {T} */ (result.data);
}

try {
  const current = must(
    await db
      .from('competitions')
      .select('id, name, held_on, court_count, halls(name, court_count)')
      .eq('is_current', true)
      .limit(2),
    '大会'
  );
  if (current.length !== 1) throw new Error('「いまの大会」がちょうど 1 つではありません');
  const competitionRow = current[0];
  const competitionId = competitionRow.id;

  const [teams, divisions, stages, participants] = await Promise.all([
    db
      .from('teams')
      .select('id, name, team_number')
      .eq('competition_id', competitionId)
      .order('team_number')
      .limit(10),
    db
      .from('divisions')
      .select('id, name')
      .eq('competition_id', competitionId)
      .order('sort_order')
      .limit(10),
    db
      .from('stages')
      .select('id, name, format')
      .eq('competition_id', competitionId)
      .order('sort_order')
      .limit(10),
    db
      .from('participants')
      .select('team_id, roster_order, level_comment, enthusiasm, players(player_number, name)')
      .eq('competition_id', competitionId)
      .order('roster_order')
      .limit(500),
  ]).then(([t, d, s, p]) => [must(t, 'チーム'), must(d, '部'), must(s, '段'), must(p, '参加者')]);

  const settings = must(
    await db
      .from('match_settings')
      .select('stage_id, division_id, max_game_count')
      .in(
        'stage_id',
        stages.map((stage) => stage.id)
      )
      .limit(100),
    'ゲーム数'
  );

  const teamNameById = new Map(teams.map((team) => [team.id, team.name]));
  const divisionNameById = new Map(divisions.map((division) => [division.id, division.name]));
  const stageNameById = new Map(stages.map((stage) => [stage.id, stage.name]));
  const hall = Array.isArray(competitionRow.halls) ? competitionRow.halls[0] : competitionRow.halls;

  const competition = {
    name: competitionRow.name,
    heldOn: competitionRow.held_on,
    hallName: hall?.name ?? '',
    hallCourtCount: hall?.court_count ?? competitionRow.court_count,
    courtCount: competitionRow.court_count,
    teams: teams.map((team) => ({ name: team.name, number: team.team_number })),
    divisions: divisions.map((division) => division.name),
    stages: stages.map((stage) => ({ name: stage.name, format: stage.format })),
    gameCounts: stages.flatMap((stage) =>
      divisions.flatMap((division) => {
        const setting = settings.find(
          (s) => s.stage_id === stage.id && s.division_id === division.id
        );
        return setting
          ? [
              {
                stage: stageNameById.get(stage.id),
                division: divisionNameById.get(division.id),
                count: setting.max_game_count,
              },
            ]
          : [];
      })
    ),
  };

  const roster = participants.map((participant) => {
    const player = Array.isArray(participant.players)
      ? participant.players[0]
      : participant.players;
    return {
      playerNumber: player.player_number,
      name: player.name,
      team: participant.team_id ? (teamNameById.get(participant.team_id) ?? null) : null,
      levelComment: participant.level_comment ?? '',
      enthusiasm: participant.enthusiasm ?? '',
    };
  });

  const grid = parseCsv(readFileSync(sheetPath, 'utf8')).rows.map((row) => row.cells);
  const { problems, files } = convertFifthDrawSheet({ grid, competition, roster, placeholder });
  if (!files) {
    console.error(`作れませんでした（${problems.length} 件）。何も書き出していません。\n`);
    for (const problem of problems) console.error(`- ${problem}`);
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text);

  const matchCount = files['試合.csv'].trim().split('\n').length - 1;
  console.log(`${competition.name}（${competition.heldOn}）の 3 枚を ${outDir} に書き出しました。`);
  console.log(`試合 ${matchCount} 件・選手 ${roster.length} 人`);
  if (placeholder) console.log('\n※ 仮の割り当てで作りました。本番には取り込まないでください。');
  console.log(
    `\n次は取り込み: node --env-file=.env.local scripts/import-competition.mjs ${outDir}`
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
