// 試し用の大会の中身（架空の名前・見本の点）と、「最初に戻す」。
// **手を出すのは開催日 2000-01-01 で「いまの大会」でない大会だけ。**
// 仕様: docs/specs/2026-12-31-mock-competition.md
import { buildCompetitionPlan } from './competition-csv.mjs';
import { convertFifthDrawSheet } from './fifth-sheet.mjs';
import { importCompetition } from './import-competition-db.mjs';
import { MOCK_HELD_ON } from './mock-held-on.mjs';

export { MOCK_HELD_ON };

/** 本物の選手番号と重ならない番号 */
export const MOCK_PLAYER_NUMBERS = Array.from({ length: 72 }, (_, i) => 9001 + i);

const STAGE_PRELIMINARY = '前哨戦';

// 名字だけにしているのは、狭い画面でペアの名前が省略されないようにするため
const NAMES = (
  '青木 赤坂 秋山 浅野 麻生 荒井 飯田 池上 石原 磯部 市川 稲葉 今井 岩瀬 上原 内海 梅田 江口 ' +
  '大沢 大橋 岡野 小川 奥村 織田 柏木 片山 金子 川島 菊地 北村 木下 久保 倉田 栗原 黒沢 小池 ' +
  '小松 近藤 坂井 桜庭 佐野 沢田 篠原 柴崎 島津 白石 杉浦 須藤 関口 瀬戸 高瀬 滝沢 竹内 田辺 ' +
  '千葉 塚本 辻村 寺田 戸塚 中西 永井 西尾 野口 橋爪 浜田 原口 平野 福原 藤沢 堀江 前川 松尾'
).split(' ');

const TEAM_NAMES = ['中日本A', '中日本B', '東日本', '西日本'];
const DIVISIONS = ['1部', '2部', '3部'];
/** 段ごとのゲーム数（前哨戦は 1 ゲーム、団体戦は 2 ゲーム先取） */
const GAME_COUNTS = { 前哨戦: 1, 団体戦: 3 };

const COMPETITION = {
  name: '試し用の大会',
  heldOn: MOCK_HELD_ON,
  // 会場は名前で使い回されて面数が上書きされるので、本物と重ならない架空の名前にする
  hallName: '試し用の架空体育館',
  hallCourtCount: 10,
  courtCount: 10,
  teams: TEAM_NAMES.map((name, i) => ({ name, number: i + 1 })),
  divisions: DIVISIONS,
  stages: Object.keys(GAME_COUNTS).map((name) => ({ name, format: 'league' })),
  gameCounts: Object.entries(GAME_COUNTS).flatMap(([stage, count]) =>
    DIVISIONS.map((division) => ({ stage, division, count }))
  ),
};

const ROSTER = MOCK_PLAYER_NUMBERS.map((playerNumber, i) => ({
  playerNumber,
  name: NAMES[i],
  team: TEAM_NAMES[Math.floor(i / (MOCK_PLAYER_NUMBERS.length / TEAM_NAMES.length))],
  levelComment: '',
  enthusiasm: '',
}));

/**
 * 運営シートの読み取り結果（仮の名前だけの見本）から、取り込む計画を作る。
 * @param {string[][]} grid
 */
export function buildMockPlan(grid) {
  const { problems, files } = convertFifthDrawSheet({
    grid,
    competition: COMPETITION,
    roster: ROSTER,
    placeholder: true,
  });
  if (!files) return { problems, plan: null };
  return buildCompetitionPlan({
    competitionCsv: files['大会.csv'],
    playersCsv: files['選手.csv'],
    matchesCsv: files['試合.csv'],
  });
}

/**
 * 前哨戦の見本の点。15 点先取・デュースなし。打つたびに同じ点になるよう、乱数は使わない。
 * @param {number} index 何試合目か（0 始まり）
 */
export function sampleScore(index) {
  const loser = (index * 7 + 5) % 15;
  const aWins = (index * 5) % 7 < 4;
  return { sideAScore: aWins ? 15 : loser, sideBScore: aWins ? loser : 15 };
}

/** @typedef {import('@supabase/supabase-js').SupabaseClient} Db */

/** @param {{ data: any, error: { message: string } | null }} result @param {string} what */
function must(result, what) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/**
 * 何かを消したり書いたりする前の確認（読むだけ）。危なければ投げる。
 * @param {Db} db
 * @returns {Promise<string | null>} いまある試し用の大会の id。まだ無ければ null
 */
async function checkMockTarget(db) {
  const found = must(
    await db.from('competitions').select('id, is_current').eq('held_on', MOCK_HELD_ON).limit(5),
    '大会の検索'
  );
  if (found.some((competition) => competition.is_current)) {
    throw new Error(
      `開催日 ${MOCK_HELD_ON} の大会が「いまの大会」になっています。本物の大会かもしれないので、何もせず止めました。`
    );
  }
  if (found.length > 1) {
    throw new Error(
      `開催日 ${MOCK_HELD_ON} の大会が ${found.length} 件あります。何もせず止めました。`
    );
  }

  // 選手は番号で見分けて名前を上書きするので、本物の人の番号なら止める
  const players = must(
    await db
      .from('players')
      .select('player_number, name, participants(competitions(held_on, is_current))')
      .in('player_number', MOCK_PLAYER_NUMBERS)
      .limit(MOCK_PLAYER_NUMBERS.length),
    '選手の確認'
  );
  const mockNameOf = new Map(ROSTER.map((player) => [player.playerNumber, player.name]));
  const taken = players.filter((player) =>
    player.participants.length === 0
      ? // 途中で失敗したあとは、試し用の人だけが参加なしで残る。名前が違えば、別の人の登録とみなす
        player.name !== mockNameOf.get(player.player_number)
      : player.participants.some(
          ({ competitions }) => competitions.held_on !== MOCK_HELD_ON || competitions.is_current
        )
  );
  if (taken.length > 0) {
    throw new Error(
      `選手番号 ${taken.map((p) => p.player_number).join('・')} は、試し用でない人が使っています。何もせず止めました。`
    );
  }
  return found[0]?.id ?? null;
}

/**
 * 試し用の大会を「前哨戦が全部終わったところ」にする。無ければ作り、あれば最初に戻す。
 * @param {Db} db
 * @param {import('./competition-csv.mjs').CompetitionPlan} plan
 * @param {{ importPlan?: typeof importCompetition }} [deps] テストが取り込みを差し替える
 */
export async function resetMockCompetition(db, plan, { importPlan = importCompetition } = {}) {
  if (plan.competition.heldOn !== MOCK_HELD_ON) {
    throw new Error(`開催日が ${MOCK_HELD_ON} でない中身は入れられません。何もせず止めました。`);
  }
  const existingId = await checkMockTarget(db);

  // 点が入った大会は取り込みが断るので、試合を先に消す（点・出場者・審判も一緒に消える）
  if (existingId) {
    const old = must(
      await db
        .from('matches')
        .select('id, matchups!inner(stages!inner(competition_id))')
        .eq('matchups.stages.competition_id', existingId)
        .limit(500),
      '試合の検索'
    );
    if (old.length > 0) {
      must(
        await db
          .from('matches')
          .delete()
          .in(
            'id',
            old.map((match) => match.id)
          ),
        '試合の削除'
      );
    }
  }

  const result = await importPlan(db, plan);

  const preliminary = must(
    await db
      .from('matches')
      .select(
        'id, court_number, order_in_court, matchups!inner(stages!inner(competition_id, name))'
      )
      .eq('matchups.stages.competition_id', result.competitionId)
      .eq('matchups.stages.name', STAGE_PRELIMINARY)
      .limit(100),
    '前哨戦の検索'
  );
  preliminary.sort(
    (a, b) => a.order_in_court - b.order_in_court || a.court_number - b.court_number
  );

  must(
    await db.from('game_scores').upsert(
      preliminary.map((match, index) => {
        const { sideAScore, sideBScore } = sampleScore(index);
        return {
          match_id: match.id,
          game_number: 1,
          side_a_score: sideAScore,
          side_b_score: sideBScore,
        };
      }),
      { onConflict: 'match_id,game_number' }
    ),
    '見本の点の追加'
  );

  // 同じ回の試合は同じ時刻にする（9 時から 20 分ごと）
  for (const round of new Set(preliminary.map((match) => match.order_in_court))) {
    const startedAt = new Date(`${MOCK_HELD_ON}T09:00:00+09:00`);
    startedAt.setMinutes(startedAt.getMinutes() + (round - 1) * 20);
    const finishedAt = new Date(startedAt.getTime() + 15 * 60 * 1000);
    must(
      await db
        .from('matches')
        .update({
          status: 'done',
          started_at: startedAt.toISOString(),
          finished_at: finishedAt.toISOString(),
        })
        .in(
          'id',
          preliminary.filter((match) => match.order_in_court === round).map((match) => match.id)
        ),
      '試合の終了'
    );
  }

  return { ...result, finishedMatches: preliminary.length };
}
