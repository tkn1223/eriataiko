/**
 * /courts（結果LIVE）の画面の形。
 *
 * 元は `sample-data.ts` に型と見本の固定値が同居していたが、DB につないだいまは
 * 「画面の型」と「テスト用の値」を分ける（`/me` と同じ形。PR #53）。型はここ、
 * 値は各テストファイルが自前で小さく組む。
 * `src/usecases/build-courts-view.ts`（DB の行 → ここの型への変換）も、
 * この型をそのまま返す。
 *
 * ゲーム 1 つぶんの得点は src/domain/scoring.ts の GameScore
 * （{ gameNumber, sideAScore, sideBScore }）をそのまま使う。「終わったゲーム」
 * 「進行中のゲーム」を分けて持たない。上限ゲーム数ぶんの枠をどれも押せる形にしたため
 * （docs/specs/2026-09-04-finish-match.md、PR #52 レビュー指摘1）。
 *
 * チームの色・部の色の対応は src/domain/class-labels.ts の 1 か所だけ。ここには持たない
 * （チーム番号はそのまま、部は「文字 + 色の番号」の `ClassLabel` で持つ）。
 */

import type { ClassLabel } from '@/domain/class-labels';
import type { GameScore } from '@/domain/scoring';

export type { ClassLabel, GameScore };

/**
 * コートのカードが 0 枚のときの理由。画面は理由ごとに別の日本語を出す
 * （真っ白だと「アプリが壊れている？」と思われる）。
 * - courts-undecided: 試合は残っているのに、コートが 1 つも決まっていない（朝）
 * - all-finished: 試合は全部終わった（夕方）
 * - no-matches: 試合がそもそも 1 つも登録されていない
 */
export type CourtsEmptyReason = 'courts-undecided' | 'all-finished' | 'no-matches';

export type CourtTeam = {
  /** `teams.team_number`。まだ決まっていなければ null（薄い色になる）。 */
  teamNumber: number | null;
  /**
   * チーム名（`teams.name`。例: '愛知南'）。得点板の枠の上に出す。チームが決まっていなければ null。
   * 省略できるのは、チーム名を出さない画面（進行表など）と、古い形のテストの値のため。
   */
  teamName?: string | null;
  /** 決まっていれば選手名（ダブルスは2人）。まだ決まっていなければ空配列。 */
  players: string[];
  /**
   * 出場者がまだ決まっていない側の空枠ラベル（`matchups.side_x_slot_label`。例: '予選1位'）。
   * 決まっていれば null。`players` が空のときだけ意味を持つ。
   */
  slotLabel: string | null;
};

export type LiveMatch = {
  /** `matches.id`。得点を保存する入口（`POST /api/matches/[matchId]/scores`）の宛先。 */
  matchId: string;
  classLabel: ClassLabel;
  /** 例: '予選 1回戦' */
  roundLabel: string;
  teamA: CourtTeam;
  teamB: CourtTeam;
  /** 自分の試合には印を付ける。 */
  isMine: boolean;
  /**
   * 得点が入っている枠だけを持てばよい（無い枠は 0 対 0 として扱う）。
   * ページ側で持つ得点状態の初期値としても使う。
   */
  scores: GameScore[];
  /**
   * 勝つのに必要なゲーム数を決める上限。予選リーグ = 1、決勝トーナメント = 3（2 本先取）。
   * DB の `matches.max_game_count` と同じ名前・同じ意味。
   */
  maxGameCount: number;
};

/** 画面を開いている間だけの得点。ページが持ち、カードは受け取って出すだけ。 */
export type LiveScore = {
  scores: GameScore[];
  /** 試合が終わったか。終わったコートは得点を押せなくする。 */
  finished: boolean;
  /**
   * 1 点でも入ったことがあるか。呼出中から入力を始めたコートを、0 対 0 に戻しても
   * LIVE の見た目のままにするのに使う（入口の側も一度 LIVE にした試合は呼出中に戻さない）。
   * 進行中として読み込んだコートは最初から true。
   */
  started: boolean;
};

export type NextMatch = {
  /**
   * `matches.id`。呼出中のコートで先に枠を出すのに使う
   * （docs/specs/2026-09-19-save-score-from-courts.md の「決めたこと」1）。
   */
  matchId: string;
  classLabel: ClassLabel;
  /** 例: '予選 1回戦'。呼出中の枠を LIVE の見た目に切り替えたときにも使う。 */
  roundLabel: string;
  teamA: CourtTeam;
  teamB: CourtTeam;
  /** 自分の次の試合には名前を強調する。 */
  isMine: boolean;
  /** LIVE に切り替わったときに並べる枠の数。DB の `matches.max_game_count` と同じ。 */
  maxGameCount: number;
};

/**
 * 担当を取る・やめる操作の途中経過（送っている最中、または送り直し待ち）。
 * 画面はこの間、操作の結果になったものとして見せる（取るなら自分が担当、やめるなら担当なし）。
 * 電波が細くて操作が失敗しても入力は止めない（仕様 ⑤）。
 */
export type ScorerOpState = {
  kind: 'claim' | 'release';
  /** 一度失敗して、送り直しを待っている。 */
  retrying: boolean;
};

/**
 * 送った点が「担当ではない」と断られたときの知らせ（仕様 ⑧⑨）。カードの中に出し、閉じるまで残す。
 * 送れなかった点数を出すのは、点数が食い違っていたときに口で伝えられるようにするため。
 */
export type ScorerRejection = {
  /** 入口が返した理由（「愛知北のじろうさんが担当しています。」）。 */
  message: string;
  /** 送れなかった点（ゲーム番号順）。 */
  games: GameScore[];
};

/**
 * 送る・送り直す仕組み（`use-score-sync.ts`）がコートに渡す、いまの保存状況。
 * 案内が無ければ何も出さない。
 */
export type ScoreSyncStatus = {
  /** 担当を取る・やめる操作を送っている途中の様子。無ければ null / 省略。 */
  scorerOp?: ScorerOpState | null;
  /** 担当を取る・やめる操作が断られた日本語の理由（担当が移ったのが理由のときは出さない）。無ければ null / 省略。 */
  scorerOpMessage?: string | null;
  /** 送った点が担当でないと断られたときの知らせ。無ければ null / 省略。 */
  scorerRejection?: ScorerRejection | null;
  /** つながらない・5xx・429 で送り直している間の案内。無ければ null。 */
  retryingMessage: string | null;
  /** 4xx で断られ、送り直さないと決めたときの日本語の理由。無ければ null。 */
  rejectedMessage: string | null;
  /**
   * 試合の終了を送っている途中か。「終了を送っています」の印。
   * 点が届くのを待っている間・送信中・送り直し待ちを全部含む（まだ記録されたと確かめられていない）。
   */
  finishing: boolean;
  /** 終了を送り直している最中か（`finishing` のうち、一度失敗して待っている間）。 */
  finishRetrying: boolean;
  /** 終了を入口に断られた（または点が送れていないので送らなかった）ときの日本語の理由。無ければ null。 */
  finishRejectedMessage: string | null;
  /** 終了を送っている試合の、棄権した側（確認画面で選んだもの）。棄権が無ければ null / 省略。 */
  finishRetiredSide?: 'A' | 'B' | null;
};

/**
 * 試合 1 つぶんの、預かり場所（`use-score-sync.ts`）の中身。
 * 画面を作り直したとき（下のメニューで別の画面から戻ったとき）に、
 * サーバーから読んだ数字より「手元の数字」を優先して出すために、数字ごと渡す
 * （docs/specs/2026-09-19-save-score-from-courts.md の「2026-10-04 の書き直し」）。
 */
export type MatchSyncState = ScoreSyncStatus & {
  /**
   * この試合で一度でも 0 対 0 以外の点を押したか（あとで 0 対 0 に戻しても true）。
   * 呼出中から始めた試合を、別の画面から戻ったときも LIVE の見た目に保つのに使う
   * （`LiveScore.started` と同じ決まり）。
   */
  started: boolean;
  /**
   * 届いた点より優先して出す、手元のゲームの点数（いま押している値）。無ければ空。
   * - まだサーバーに届いたと確かめられていない（送信中・送り直し待ち）。入口に断られたまま、は含めない（もう送らないため）
   * - 届いたが、購読（Realtime）でまだ戻ってきていない（戻るのを待ちきるまで）
   * 後者を含めるのは、送れた直後に自分の 1 つ前の値の知らせが遅れて届くと、数字が戻って見え、
   * そこで押すと 1 点ぶん数えそこねるため（`use-score-sync.ts` の「戻り待ち」）。
   */
  pendingScores: GameScore[];
};

/**
 * 試合 1 つぶんの「いまの様子」。画面が持つ元データ（サーバーから読んだ行と、あとから届いた変化を
 * 当てた結果）で、コートのカード（`Court`）はここから `derive-courts.ts` が組み立てる。
 *
 * カードの形（`LiveMatch` / `NextMatch`）ではなく平らな一覧で持つのは、届いた変化が
 * 「どの試合の状態が変わったか」の形で来るため。カードの形のままだと、変化のたびに
 * 木を辿って差し替えることになり、試合がコートを移るときや、次の試合が繰り上がるときに崩れる。
 */
export type CourtMatchStatus = 'waiting' | 'live' | 'done';

/** 試合の審判の名前。決まっていない役は null。 */
export type MatchReferees = {
  /** 主審（得点を入力する人）。 */
  umpire: string | null;
  lineJudge: string | null;
};

export type CourtMatch = {
  /** 進行表だけが持つ（試合速報は読まない）。審判の無い試合には付かない。 */
  referees?: MatchReferees;
  matchId: string;
  status: CourtMatchStatus;
  /** `matches.ending`。棄権の印（'retired_side_a' / 'retired_side_b'）。普通は 'normal'。 */
  ending: string;
  courtNumber: number | null;
  orderInCourt: number | null;
  /** 終了した時刻（ISO 8601）。終了していなければ null。「1 つ前」を決めるのに使う。 */
  finishedAt: string | null;
  /** いまの入力担当（`matches.scorer_participant_id`）。いなければ null。 */
  scorerParticipantId: string | null;
  /** 担当になった時刻（`matches.scorer_claimed_at`、ISO 8601）。 */
  scorerClaimedAt: string | null;
  /**
   * ゲーム番号 → そのゲームの点が最後に保存された時刻（`game_scores.updated_at`、ISO 8601）。
   * 担当になった時刻とこの一番新しいものの遅いほうから 5 分たつと、担当は外れた扱いになる（`scorer-view.ts`）。
   * ゲームごとに持つのは、届く知らせがゲーム 1 つぶんの行だから（一番新しい値だけを持つと、
   * 届いた行で置き換えられない）。
   */
  scoreSavedAtByGame: Record<number, string>;
  /**
   * 終了を取り消して直している試合か。この画面で取り消した、または取り消されたのを見た試合だけ true。
   * 取り消しても表には痕が残らない（live に戻り、finished_at が空になるだけ）ので、
   * 開き直した画面では分からない（ただの進行中として出る）。
   */
  reopened: boolean;
  classLabel: ClassLabel;
  roundLabel: string;
  teamA: CourtTeam;
  teamB: CourtTeam;
  isMine: boolean;
  /**
   * 自分が出る側。自分の試合のときだけ入る（進行表が、名前の横に金の点を付けるのに使う）。
   * 試合速報には使わない。
   */
  mySide?: 'A' | 'B';
  maxGameCount: number;
  /** サーバーから届いた得点（手元で押した分も含む）。無い枠は 0 対 0。 */
  scores: GameScore[];
};

/**
 * 「1 つ前」の試合（そのコートで、終了の時刻が一番新しい終わった試合）。
 * 「直す」を押すと終了が取り消され、その試合が「直し中」として戻ってくる。
 */
export type PreviousMatch = {
  matchId: string;
  classLabel: ClassLabel;
  roundLabel: string;
  teamA: CourtTeam;
  teamB: CourtTeam;
  isMine: boolean;
  /** 終わった試合の得点。実際にプレーされたゲームだけを出すのは画面の側。 */
  scores: GameScore[];
  maxGameCount: number;
  /** `matches.ending`。棄権で終わった試合には「（◯◯ 棄権）」を添え、勝ちを相手側にする。 */
  ending: string;
};

export type Court = {
  courtNumber: number;
  /**
   * 今の試合。進行中が 2 つ以上あるときは、順番（`order_in_court`）が後のほう。
   * 無いコートは「呼出中」または「予定なし」になる。
   */
  live: LiveMatch | null;
  /** 次の試合。無ければコートに「次」は出さない。 */
  next: NextMatch | null;
  /**
   * 直し中の試合（終了を取り消して、点を直している試合）。得点の枠付きで出す。
   * 進行中が 2 つ以上あるときの、順番が前のほう。または、取り消されたのを見た試合。
   */
  fixing: LiveMatch[];
  /** 1 つ前の試合。直し中の試合があるときは出さない（2 つ以上前の試合を直せないようにするため）。 */
  previous: PreviousMatch | null;
};

/**
 * このコートにいま入力できる試合の id。進行中があればその試合、無くて
 * 呼出中（選手だけ）なら次の試合。どちらも無ければ null（入力できない）。
 * `use-score-sync.ts` の `sync` に渡す宛先や、`statusByMatchId` を引く鍵に使う。
 */
export function activeMatchId(court: Court, canInput: boolean): string | null {
  if (court.live) return court.live.matchId;
  if (canInput && court.next) return court.next.matchId;
  return null;
}
