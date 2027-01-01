import {
  classLabelsByDivisionId,
  UNKNOWN_CLASS_LABEL,
  type ClassLabel,
  type DivisionRow,
} from '@/domain/class-labels';
import { pickCurrentStage } from '@/domain/current-stage';
import { matchOutcome, matchWinner, retiredSideOf } from '@/domain/match-rules';
import type { GameScore } from '@/domain/scoring';
import {
  buildStandings,
  decidingStageSortOrder,
  matchupResult,
  type MatchInput,
  type MatchupInput,
} from '@/domain/standings';
import type {
  BracketStage,
  CardMatch,
  CardStatus,
  Champion,
  KoBracketView,
  KoMatch,
  KoSlot,
  LeagueCard,
  StandingRow,
  Team,
} from '@/mock/ui/bracket/types';

/**
 * 対戦表（`/bracket`）を DB の行から組み立てる。DB も HTTP も触らない純粋な計算。
 *
 * 仕様: docs/specs/2026-10-07-bracket-real-data.md
 * 層の分け方は AGENTS.md の「db が読む → usecases が画面の形に組む → page.tsx は呼ぶだけ」に従う
 * （読み取りは `src/db/bracket.ts`）。勝敗と順位の計算は作り直さず
 * `src/domain/standings.ts`（matchupResult / buildStandings）に任せる。
 */

export type BracketViewDivisionRow = DivisionRow;

export type BracketViewTeamRow = {
  id: string;
  /** `teams.team_number`（そのまま。色の対応は `src/domain/class-labels.ts`）。 */
  teamNumber: number;
  name: string;
  sortOrder: number;
};

export type BracketViewPlayerRow = {
  /** `match_players.side`。'a' | 'b'。 */
  side: string;
  orderInPair: number;
  name: string;
};

export type BracketViewMatchRow = {
  id: string;
  /** `matches.status`。'waiting' | 'live' | 'done'。 */
  status: string;
  /** `matches.ending`。'normal' | 'retired_side_a' | 'retired_side_b'。 */
  ending: string;
  maxGameCount: number;
  divisionId: string;
  orderInMatchup: number;
  players: BracketViewPlayerRow[];
  gameScores: GameScore[];
};

/** 対戦（`matchups` の 1 行）。段の種類と並びは段から持ってくる（フラットにして渡す）。 */
export type BracketViewMatchupRow = {
  id: string;
  /** その対戦が属する段の `stages.id`。 */
  stageId: string;
  /** その対戦が属する段の `stages.format`。'league' | 'knockout'。 */
  stageFormat: string;
  stageSortOrder: number;
  roundName: string;
  sortOrder: number;
  sideATeamId: string | null;
  sideBTeamId: string | null;
  /** 相手がまだ決まっていない側の空枠の名前（例: '予選1位'）。決まっていれば null。 */
  sideASlotLabel: string | null;
  sideBSlotLabel: string | null;
  matches: BracketViewMatchRow[];
};

/** 段（`stages` の 1 行）。対戦がまだ無い段にもタブを出すので、対戦とは別に受け取る。 */
export type BracketViewStageRow = {
  id: string;
  name: string;
  /** `stages.format`。'league' | 'knockout'。 */
  format: string;
  sortOrder: number;
};

export type BracketViewInput = {
  /** 選手として入った人のチームの `teams.id`。観戦者・未入場・チームに入っていない人は null。 */
  myTeamId: string | null;
  divisions: BracketViewDivisionRow[];
  teams: BracketViewTeamRow[];
  stages: BracketViewStageRow[];
  /** 総当たり・トーナメントの両方の段の対戦。 */
  matchups: BracketViewMatchupRow[];
  /** 読む上限を超えた（読み切れていない）。黙って欠けさせず、画面で知らせる。 */
  truncated: boolean;
};

export type BracketView = {
  teams: Team[];
  /** 総当たりの段すべての対戦。どの段のものかは `stageId`。 */
  leagueCards: LeagueCard[];
  /** 段（並び順）。タブと帯の小見出しに使う。 */
  stages: BracketStage[];
  /** 最初に開くタブの段。段が無ければ null。 */
  currentStageId: string | null;
  /** 順位の公開前（隠すとき）は null。 */
  standings: StandingRow[] | null;
  /** 順位の①を数える段の名前。順位表の列の名前に使う。 */
  standingsStageName: string;
  /** 順位に数える試合（総当たりの段すべて）が、すべて終わったか。 */
  standingsFinal: boolean;
  /** 自分のチームの番号。選手として入った人でチームがあるときだけ。 */
  selfTeamNumber: number | null;
  /** 総当たりの対戦が 1 つでも登録されているか。無ければ画面は案内だけを出す。 */
  hasLeagueMatchups: boolean;
  koBracket: KoBracketView;
  truncated: boolean;
};

const LEAGUE_FORMAT = 'league';
const KNOCKOUT_FORMAT = 'knockout';
/** 決勝トーナメントの対戦の数（4 チーム大会: 準決勝 2・決勝・3位決定戦）。 */
const KNOCKOUT_MATCHUP_COUNT = 4;

function toMatchInput(match: BracketViewMatchRow): MatchInput {
  return {
    maxGameCount: match.maxGameCount,
    gameScores: match.gameScores,
    status: match.status,
    ending: match.ending,
  };
}

function toCardStatus(status: string): CardStatus {
  if (status === 'done') return 'done';
  if (status === 'live') return 'live';
  return 'waiting';
}

/**
 * 対戦の状態。中の試合が全部終わった → 終了、全部まだ → 未、それ以外 → 試合中。
 * 試合がまだ 1 つも登録されていない対戦は、何も始まっていないので「未」。
 */
export function statusOfMatchup(matches: BracketViewMatchRow[]): CardStatus {
  if (matches.length === 0) return 'waiting';
  if (matches.every((match) => match.status === 'done')) return 'done';
  if (matches.every((match) => match.status === 'waiting')) return 'waiting';
  return 'live';
}

/** 段 → 対戦の順（画面に出す順）。 */
function byDisplayOrder(a: BracketViewMatchupRow, b: BracketViewMatchupRow): number {
  return a.stageSortOrder - b.stageSortOrder || a.sortOrder - b.sortOrder;
}

function namesOf(players: BracketViewPlayerRow[], side: 'a' | 'b'): string[] {
  return players
    .filter((player) => player.side === side)
    .sort((a, b) => a.orderInPair - b.orderInPair)
    .map((player) => player.name);
}

function toCardMatch(
  match: BracketViewMatchRow,
  classLabelById: Map<string, ClassLabel>
): CardMatch {
  const status = toCardStatus(match.status);
  const base = {
    id: match.id,
    classLabel: classLabelById.get(match.divisionId) ?? UNKNOWN_CLASS_LABEL,
    status,
    teamAPlayers: namesOf(match.players, 'a'),
    teamBPlayers: namesOf(match.players, 'b'),
  };
  if (status === 'waiting') return base;

  const [gamesWonA, gamesWonB] = matchOutcome(match.gameScores, match.maxGameCount).wonGames;
  if (status !== 'done') return { ...base, gamesWonA, gamesWonB };

  // 終わった試合だけ、勝ちを出す（棄権なら相手の勝ち。決め方は matchWinner 1 か所）
  const winner = matchWinner(match.gameScores, match.maxGameCount, match.ending) ?? undefined;
  const retiredSide = retiredSideOf(match.ending) ?? undefined;
  return { ...base, gamesWonA, gamesWonB, winner, retiredSide };
}

function toLeagueCard(
  matchup: BracketViewMatchupRow,
  teamA: BracketViewTeamRow,
  teamB: BracketViewTeamRow,
  classLabelById: Map<string, ClassLabel>,
  hideTotals: boolean
): LeagueCard {
  const status = statusOfMatchup(matchup.matches);
  const matches = [...matchup.matches]
    .sort((a, b) => a.orderInMatchup - b.orderInMatchup)
    .map((match) => toCardMatch(match, classLabelById));
  const card = {
    id: matchup.id,
    stageId: matchup.stageId,
    teamA: teamA.teamNumber,
    teamB: teamB.teamNumber,
    status,
    matches,
  };
  if (status === 'waiting' || hideTotals) return card;

  const [gamesWonA, gamesWonB] = matchupResult(matchup.matches.map(toMatchInput)).wonMatches;
  return { ...card, gamesWonA, gamesWonB };
}

function toKoSlot(
  teamId: string | null,
  slotLabel: string | null,
  teamById: Map<string, BracketViewTeamRow>
): KoSlot {
  const team = teamId ? teamById.get(teamId) : undefined;
  if (team) return { label: team.name, isDecided: true, teamNumber: team.teamNumber };
  return { label: slotLabel ?? '未定', isDecided: false };
}

function toKoMatch(
  matchup: BracketViewMatchupRow,
  teamById: Map<string, BracketViewTeamRow>
): KoMatch {
  const status = statusOfMatchup(matchup.matches);
  const base = {
    id: matchup.id,
    slotA: toKoSlot(matchup.sideATeamId, matchup.sideASlotLabel, teamById),
    slotB: toKoSlot(matchup.sideBTeamId, matchup.sideBSlotLabel, teamById),
    status,
  };
  if (status === 'waiting') return base;

  const [scoreA, scoreB] = matchupResult(matchup.matches.map(toMatchInput)).wonMatches;
  return { ...base, scoreA, scoreB };
}

/** 優勝は決勝の対戦だけで決まる。終わって勝ちが決まり、勝った側のチームが分かるときだけ。 */
function championOf(
  finalMatchup: BracketViewMatchupRow,
  teamById: Map<string, BracketViewTeamRow>
): Champion {
  const result = matchupResult(finalMatchup.matches.map(toMatchInput));
  if (!result.finished || result.winner === null) return { decided: false };

  const winnerTeamId = result.winner === 'A' ? finalMatchup.sideATeamId : finalMatchup.sideBTeamId;
  const winnerTeam = winnerTeamId ? teamById.get(winnerTeamId) : undefined;
  return winnerTeam ? { decided: true, teamName: winnerTeam.name } : { decided: false };
}

/**
 * 決勝トーナメントの勝ち上がり表。
 *
 * **どの対戦が準決勝・決勝・3位決定戦かは、`round_name`（回戦の呼び方）では決めない。**
 * 呼び方は大会ごとに違い（「準決勝1」「SF1」…）、名前で決めると違う年に黙って壊れる。
 * 代わりに、決勝の段の対戦を sort_order の順に並べた位置で決める
 * （1・2 番目 = 準決勝、3 番目 = 決勝、4 番目 = 3位決定戦）。
 * 4 つ以外のときは、どれが決勝か決められないので、並べずに「想定外の形」として知らせる。
 * 4 つでも並び順が重なっていれば同じく知らせる。重なった 2 つの前後は読み込みのたびに
 * 変わりうるので、決勝と3位決定戦が入れ替わった間違いの表を黙って出してしまうため。
 */
function buildKoBracket(
  knockoutMatchups: BracketViewMatchupRow[],
  teamById: Map<string, BracketViewTeamRow>,
  leagueFinished: boolean,
  leagueName: string
): KoBracketView {
  if (knockoutMatchups.length === 0) return { kind: 'not-registered' };
  if (knockoutMatchups.length !== KNOCKOUT_MATCHUP_COUNT) {
    return { kind: 'unexpected-shape', matchupCount: knockoutMatchups.length };
  }
  const distinctOrders = new Set(
    knockoutMatchups.map((matchup) => `${matchup.stageSortOrder}-${matchup.sortOrder}`)
  );
  if (distinctOrders.size !== knockoutMatchups.length) return { kind: 'duplicate-sort-order' };

  const [semifinal1, semifinal2, final, thirdPlace] = knockoutMatchups;
  return {
    kind: 'ready',
    data: {
      leagueFinished,
      leagueName,
      semifinals: [toKoMatch(semifinal1, teamById), toKoMatch(semifinal2, teamById)],
      final: toKoMatch(final, teamById),
      thirdPlace: toKoMatch(thirdPlace, teamById),
      champion: championOf(final, teamById),
    },
  };
}

/** 段ごとの名前と対戦数。対戦の中の試合が全部終わった対戦を「終了」と数える。 */
function toBracketStages(
  stages: BracketViewStageRow[],
  matchups: BracketViewMatchupRow[]
): BracketStage[] {
  return [...stages]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((stage) => {
      const isLeague = stage.format === LEAGUE_FORMAT;
      // 総当たりは星取表のマスに置ける対戦（両チームが決まっている）だけを数える
      const inStage = matchups.filter(
        (matchup) =>
          matchup.stageId === stage.id &&
          (!isLeague || (matchup.sideATeamId !== null && matchup.sideBTeamId !== null))
      );
      return {
        id: stage.id,
        name: stage.name,
        format: isLeague ? LEAGUE_FORMAT : KNOCKOUT_FORMAT,
        finishedCount: inStage.filter((matchup) => statusOfMatchup(matchup.matches) === 'done')
          .length,
        totalCount: inStage.length,
      };
    });
}

/** 順位表の行。 */
function toStandingRows(
  input: BracketViewInput,
  sortedTeams: BracketViewTeamRow[],
  standingsInput: MatchupInput[]
): StandingRow[] {
  const teamNumberById = new Map(sortedTeams.map((team) => [team.id, team.teamNumber]));
  return buildStandings(
    sortedTeams.map((team) => ({ teamId: team.id })),
    standingsInput
  ).map(({ teamId, ...row }) => ({
    ...row,
    teamNumber: teamNumberById.get(teamId)!,
    isSelf: input.myTeamId !== null && teamId === input.myTeamId,
  }));
}

/**
 * `hideTotals` は順位の公開前。順位とチームごとの合計は**ここで入れない**
 * （画面の部品に渡してから隠すと、ページに渡るデータを調べれば読めてしまう）。
 */
export function buildBracketView(
  input: BracketViewInput,
  { hideTotals = false }: { hideTotals?: boolean } = {}
): BracketView {
  const classLabelById = classLabelsByDivisionId(input.divisions);
  const sortedTeams = [...input.teams].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.teamNumber - b.teamNumber
  );
  const teamById = new Map(sortedTeams.map((team) => [team.id, team]));
  const matchups = [...input.matchups].sort(byDisplayOrder);

  const leagueMatchups = matchups.filter((matchup) => matchup.stageFormat === LEAGUE_FORMAT);
  const leagueCards = leagueMatchups.flatMap((matchup) => {
    const teamA = matchup.sideATeamId ? teamById.get(matchup.sideATeamId) : undefined;
    const teamB = matchup.sideBTeamId ? teamById.get(matchup.sideBTeamId) : undefined;
    // 相手がまだ決まっていない対戦は、星取表のどのマスにも置けない。
    return teamA && teamB ? [toLeagueCard(matchup, teamA, teamB, classLabelById, hideTotals)] : [];
  });

  // 順位表には決勝の対戦も含めて全部渡す。「順位は予選だけで決まる」はルールの持ち主
  // （buildStandings）が守るので、ここで予選だけに絞り込まない（絞り忘れの心配をなくす。#62）。
  const standingsInput: MatchupInput[] = matchups.flatMap((matchup) =>
    matchup.sideATeamId && matchup.sideBTeamId
      ? [
          {
            sideATeamId: matchup.sideATeamId,
            sideBTeamId: matchup.sideBTeamId,
            stageFormat: matchup.stageFormat,
            stageSortOrder: matchup.stageSortOrder,
            matches: matchup.matches.map(toMatchInput),
          },
        ]
      : []
  );
  // 予選が終わったか: 対戦が 1 つ以上あり、全部の対戦の中の試合が終わっている。
  const leagueFinished =
    leagueMatchups.length > 0 &&
    leagueMatchups.every((matchup) => matchupResult(matchup.matches.map(toMatchInput)).finished);
  const knockoutMatchups = matchups.filter((matchup) => matchup.stageFormat === KNOCKOUT_FORMAT);

  const startedStageIds = new Set(
    matchups
      .filter((matchup) => matchup.matches.some((match) => match.status !== 'waiting'))
      .map((matchup) => matchup.stageId)
  );
  const currentStage = pickCurrentStage(input.stages, (stage) => startedStageIds.has(stage.id));
  const stages = toBracketStages(input.stages, matchups);
  const leagueName = stages.filter((stage) => stage.format === LEAGUE_FORMAT).at(-1)?.name ?? '';
  const decidingOrder = decidingStageSortOrder(standingsInput);
  const standingsStageName =
    input.stages.find(
      (candidate) => candidate.format === LEAGUE_FORMAT && candidate.sortOrder === decidingOrder
    )?.name ?? '';
  const myTeam = input.myTeamId === null ? undefined : teamById.get(input.myTeamId);

  return {
    stages,
    currentStageId: currentStage?.id ?? null,
    teams: sortedTeams.map((team) => ({ number: team.teamNumber, name: team.name })),
    leagueCards,
    standings: hideTotals ? null : toStandingRows(input, sortedTeams, standingsInput),
    standingsStageName,
    standingsFinal: leagueFinished,
    selfTeamNumber: myTeam?.teamNumber ?? null,
    hasLeagueMatchups: leagueMatchups.length > 0,
    koBracket: buildKoBracket(knockoutMatchups, teamById, leagueFinished, leagueName),
    truncated: input.truncated,
  };
}
