/**
 * 対戦（チーム対チーム）の勝敗と、順位表の計算。DB も画面も触らない。
 *
 * 経緯: docs/specs/2026-09-21-standings.md。順位の決め方は docs/specs/2026-12-30-fifth-rules.md
 *
 * 型の名前は表の名前にそろえる（matchups.side_a_team_id / matches.max_game_count /
 * game_scores / matches.status）。3-b で DB の行から組み立てやすくするため。
 */

import { leadingSide, matchWinner } from '@/domain/match-rules';
import { playedGameScores, type GameScore } from '@/domain/scoring';

/** matches の 1 行。順位計算に要るぶんだけ持つ。 */
export type MatchInput = {
  maxGameCount: number;
  gameScores: GameScore[];
  /**
   * 'waiting' | 'live' | 'done'（DB の check 制約で保証されている）。'done' 以外は未終了として扱う。
   * DB の行は status が string なので、ここも string にして 3-b で型合わせが要らないようにする
   * （usecases/save-score.ts の MatchForScoring と同じ扱い）。
   */
  status: string;
  /**
   * matches.ending（'normal' | 'retired_side_a' | 'retired_side_b'）。棄権なら点数に関係なく相手の勝ち。
   * 必須にしてあるのは、渡し忘れると棄権の試合が点数どおりの勝ち負けになる（エラーは出ない）ため。
   */
  ending: string;
};

/** 対戦（matchups の 1 行）の結果。wonMatches は [A の勝ち試合数, B の勝ち試合数]。 */
export type MatchupResult = {
  finished: boolean;
  winner: 'A' | 'B' | null;
  wonMatches: [number, number];
};

/** その試合が終わっているか。DB の status をここ 1 か所で判断する。 */
function isDone(match: MatchInput): boolean {
  return match.status === 'done';
}

/** 終わった 1 試合の勝者を返す。決め方は match-rules.ts の matchWinner 1 か所。 */
function winnerOfMatch(match: MatchInput): 'A' | 'B' | null {
  return matchWinner(match.gameScores, match.maxGameCount, match.ending);
}

/**
 * 対戦の中の試合一覧から、その対戦の結果を返す。
 *
 * 中の試合が 1 つでも終わっていなければ、勝ちは決まっていない扱い（決めたこと 2）。
 */
export function matchupResult(matches: MatchInput[]): MatchupResult {
  let wonByA = 0;
  let wonByB = 0;
  for (const match of matches) {
    if (!isDone(match)) continue;

    const winner = winnerOfMatch(match);
    if (winner === 'A') wonByA += 1;
    if (winner === 'B') wonByB += 1;
  }
  const wonMatches: [number, number] = [wonByA, wonByB];

  const allDone = matches.length > 0 && matches.every(isDone);
  if (!allDone) {
    return { finished: false, winner: null, wonMatches };
  }

  // 勝ち試合数が同数なら引き分け（決めたこと 3）。leadingSide の null が引き分けを兼ねる。
  return { finished: true, winner: leadingSide(wonMatches), wonMatches };
}

/** 順位表に数える段の種類（`stages.format` の値）。決勝トーナメントは 'knockout' で、数えない。 */
const LEAGUE_FORMAT = 'league';

/** matchups の 1 行。順位計算に要るぶんだけ持つ。 */
export type MatchupInput = {
  sideATeamId: string;
  sideBTeamId: string;
  /**
   * その対戦が属する段の種類。`stages.format` と同じ名前・値（'league' / 'knockout'）。
   * DB の行は string なので、ここも string にして型合わせが要らないようにしている。
   * 必須にしてあるのは、渡し忘れると決勝の勝ちが予選の順位に混ざる（エラーは出ない。#62）ため。
   */
  stageFormat: string;
  /** その段の並び順（`stages.sort_order`）。いちばん後ろの総当たりの段が「団体戦の勝ち」になる。 */
  stageSortOrder: number;
  matches: MatchInput[];
};

/** teams の 1 行。順位計算に要るぶんだけ持つ。 */
export type TeamInput = {
  teamId: string;
};

/**
 * 順位表の 1 行。画面の行（src/ui/bracket/types.ts の StandingRow）とは別物で、
 * こちらはチーム番号や強調表示を持たない（チームの識別は teamId だけ）。
 */
export type TeamStanding = {
  teamId: string;
  /** ① いちばん後ろの総当たりの段（団体戦）で、対戦に勝った数。 */
  stageWins: number;
  /** ② 総当たりの段すべての、終わった試合の勝ち数。 */
  matchWins: number;
  /** ③ 総当たりの段すべての、終わった試合で取った点の合計（差ではない）。 */
  totalPoints: number;
  rank: number;
};

type Totals = Omit<TeamStanding, 'rank'>;

/** 順位を決める段の並び順。順位表の列の名前を出すのにも使う。総当たりの対戦が無ければ null。 */
export function decidingStageSortOrder(matchups: MatchupInput[]): number | null {
  const orders = matchups
    .filter((matchup) => matchup.stageFormat === LEAGUE_FORMAT)
    .map((matchup) => matchup.stageSortOrder);
  return orders.length === 0 ? null : Math.max(...orders);
}

/** 終わった試合の勝ちと点を、両チームの通算に足す。対戦の途中でも、終わった試合は数える。 */
function addDoneMatches(
  matches: MatchInput[],
  sideA: Totals | undefined,
  sideB: Totals | undefined
): void {
  for (const match of matches) {
    if (!isDone(match)) continue;

    const winner = winnerOfMatch(match);
    if (winner === 'A' && sideA) sideA.matchWins += 1;
    if (winner === 'B' && sideB) sideB.matchWins += 1;

    // 0 対 0 のゲーム（＝まだ行われていない枠）を除く判断は playedGameScores だけに任せる。
    // ここで自前に除くと、scoring.ts と二重管理になる（PR #53 レビュー指摘2）。
    for (const game of playedGameScores(match.gameScores)) {
      if (sideA) sideA.totalPoints += game.sideAScore;
      if (sideB) sideB.totalPoints += game.sideBScore;
    }
  }
}

/** ①〜③の物差し。0 なら並んでいる。 */
function compareTotals(a: Totals, b: Totals): number {
  return b.stageWins - a.stageWins || b.matchWins - a.matchWins || b.totalPoints - a.totalPoints;
}

/** 対戦の勝ったほうのチーム。終わっていない・引き分けなら null。 */
function winnerTeamOf(matchup: MatchupInput): string | null {
  const { winner } = matchupResult(matchup.matches);
  if (winner === null) return null;
  return winner === 'A' ? matchup.sideATeamId : matchup.sideBTeamId;
}

/**
 * ④ 直接対決。①〜③が並んだチームどうしの対戦だけを数えた勝ち数。
 * 3 チーム以上が並んでも比べるのは 1 回だけで、まだ並ぶなら同順位にする。
 */
function headToHeadWins(totals: Totals, all: Totals[], deciding: MatchupInput[]): number {
  const tiedTeamIds = new Set(
    all.filter((other) => compareTotals(totals, other) === 0).map((other) => other.teamId)
  );
  return deciding.filter(
    (matchup) =>
      tiedTeamIds.has(matchup.sideATeamId) &&
      tiedTeamIds.has(matchup.sideBTeamId) &&
      winnerTeamOf(matchup) === totals.teamId
  ).length;
}

/**
 * チームの一覧と対戦の一覧から、順位表を返す。
 *
 * ① 団体戦（並びがいちばん後ろの総当たりの段）の対戦の勝ち数 → ② 試合の勝ち数 → ③ 総得点
 * → ④ 直接対決。②③は総当たりの段すべてを数える。名前で「団体戦」を判断しないのは、
 * 段の名前を 1 文字変えただけで順位が壊れるため。
 *
 * 数えるのは**総当たり（`stageFormat === 'league'`）**の対戦だけ（#62）。呼ぶ側に任せず、ここで決勝の対戦を弾く。
 * ①〜④が同じなら同順位で、人数ぶん順位を飛ばす（例: 1, 2, 2, 4）。同順位どうしは入力順を保つ。
 */
export function buildStandings(teams: TeamInput[], matchups: MatchupInput[]): TeamStanding[] {
  const totalsByTeamId = new Map<string, Totals>();
  const allTotals = teams.map((team) => {
    const totals = { teamId: team.teamId, stageWins: 0, matchWins: 0, totalPoints: 0 };
    totalsByTeamId.set(team.teamId, totals);
    return totals;
  });

  const league = matchups.filter((matchup) => matchup.stageFormat === LEAGUE_FORMAT);
  const decidingOrder = decidingStageSortOrder(league);
  const deciding = league.filter((matchup) => matchup.stageSortOrder === decidingOrder);

  // teams に無いチーム（別の部の大会の対戦が混ざった等）は数えようがないので、分かっている側だけ足す
  for (const matchup of league) {
    addDoneMatches(
      matchup.matches,
      totalsByTeamId.get(matchup.sideATeamId),
      totalsByTeamId.get(matchup.sideBTeamId)
    );
  }
  for (const matchup of deciding) {
    const winner = totalsByTeamId.get(winnerTeamOf(matchup) ?? '');
    if (winner) winner.stageWins += 1;
  }

  const headToHead = new Map(
    allTotals.map((totals) => [totals.teamId, headToHeadWins(totals, allTotals, deciding)])
  );
  // 並べ替えと同順位の判定の両方で使う。2 か所に書くと片方だけ直して食い違う
  const compare = (a: Totals, b: Totals) =>
    compareTotals(a, b) || headToHead.get(b.teamId)! - headToHead.get(a.teamId)!;

  // Array.prototype.sort は安定ソート（ECMA-262）なので、物差しが同じチームは入力順のまま残る。
  const sorted = [...allTotals].sort(compare);

  const rows: TeamStanding[] = [];
  for (const [index, totals] of sorted.entries()) {
    // 直前と物差しが同じなら同じ順位、違えば「何番目か」がそのまま順位
    const isTiedWithPrevious = index > 0 && compare(sorted[index - 1], totals) === 0;
    rows.push({ ...totals, rank: isTiedWithPrevious ? rows[index - 1].rank : index + 1 });
  }
  return rows;
}
