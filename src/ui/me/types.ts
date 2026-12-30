/**
 * /me（マイページ）の画面の形。
 *
 * 元は sample-data.ts に型と値が同居していたが、DB につないだいまは
 * 「画面の型」と「テスト用の値」を分ける（`/courts` と同じ形）。型はここ、
 * 値は各テストファイルが自前で小さく組む。
 * `src/usecases/build-my-page-view.ts`（DB の行 → ここの型への変換）も、
 * この型をそのまま返す。
 */

import type { ClassLabel } from '@/domain/class-labels';

export type MyProfile = {
  name: string;
  /** チーム無しの参加者（入力係など）は null。 */
  teamName: string | null;
  /** `teams.team_number`。チーム無しは null（薄い色のアバターにする。色の対応は class-labels.ts）。 */
  teamNumber: number | null;
  /** 部が割り当てられていない参加者は null。 */
  classLabel: ClassLabel | null;
};

/** 大会を通しての成績。終了した試合だけから計算する（進行中の点は混ぜない）。 */
export type MyRecord = {
  wins: number;
  losses: number;
  gamesWon: number;
  gamesLost: number;
  pointDiff: number;
};

/** 試合中（live）の試合は myページに出さないので、型にも無い。 */
export type MatchStatus = 'done' | 'waiting';

export type MyMatch = {
  id: string;
  status: MatchStatus;
  /** status が 'done' のときだけ意味を持つ（勝敗）。 */
  won?: boolean;
  /** 棄権で終わった試合の、棄権した側の名前。「（◯◯ 棄権）」を添える。棄権でなければ無い。 */
  retiredNames?: string[];
  /** 例: '予選 1回戦' */
  roundLabel: string;
  /** ペアの相手の名前。省略＝シングルス。 */
  partnerName?: string;
  classLabel: ClassLabel;
  opponentNames: string[];
  /** 相手側のチーム名（ペアで違えば「・」でつないだもの）。無ければ null。 */
  opponentTeamName: string | null;
  /**
   * status が 'done' のときのゲーム数。
   * 進行中は付けない（どのゲームが終わったかが表に無く、決着前のゲームまで数えてしまうため）。
   */
  gamesWon?: number;
  gamesLost?: number;
  /** status が 'done' のときの各ゲームの得点（自分の点、相手の点の順）。 */
  gameScores?: [number, number][];
  /** status が 'waiting' のときのコート番号。null は「コート未定」。 */
  courtNumber?: number | null;
  orderInCourt?: number;
};

/** 自分が審判をする、まだ終わっていない試合。 */
export type RefereeDuty = {
  matchId: string;
  /** 主審（得点を入力する）か、線審か。 */
  role: 'umpire' | 'line_judge';
  courtNumber: number | null;
  orderInCourt: number | null;
};
