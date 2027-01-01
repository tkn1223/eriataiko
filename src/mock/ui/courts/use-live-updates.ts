'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { getSupabaseBrowserClient } from '@/db/client';
import type { LiveChange } from '@/mock/ui/courts/apply-live-change';
import type { CourtMatchStatus } from '@/mock/ui/courts/types';

/**
 * 他の人の点や試合の状態の変化を受け取る（Supabase Realtime の購読）。
 *
 * **ブラウザの Supabase クライアントは「読む」と「購読する」だけに使う。**
 * 書き込みは Route Handler 経由（`use-score-sync.ts`）。ここからは何も書かない。
 *
 * 接続は**アプリ全体で 1 本**（`appLiveHub`）。結果LIVE の画面が何回開き直されても、
 * 画面が 2 つの部品から呼んでも、Supabase との接続は 1 本で、使う人が全員いなくなったら止める。
 * 使うのは結果LIVE（`courts-page.tsx`）と進行表（`src/ui/matches/use-live-matches.ts`）の 2 画面。
 * どちらかを開いている間だけつなぐ。
 * 100 人が同時に見るので、1 人が何本も繋ぐと同時接続の枠（無料プランは 200）を食い潰す。
 *
 * 届いた行は `LiveChange` に直して渡すだけで、画面にどう当てるかは `apply-live-change.ts`。
 *
 * 仕様: docs/specs/2026-10-09-courts-live-and-finish.md（進行表からも使う: docs/specs/2026-10-14-matches-real-data.md）
 */

/** 接続の状態。'connecting' は開いた直後でまだつながっていない（案内は出さない）。 */
export type LiveConnection = 'connecting' | 'live' | 'down';

export type LiveHubEvent =
  { type: 'change'; change: LiveChange } | { type: 'connection'; state: LiveConnection };

type Listener = (event: LiveHubEvent) => void;

/** Supabase のクライアントのうち、ここで使う部分だけ（テストで偽物に差し替えるため）。 */
export type LiveClient = {
  channel: (name: string) => LiveChannel;
  removeChannel: (channel: LiveChannel) => unknown;
};

type LiveChannel = {
  on: {
    (
      type: 'postgres_changes',
      filter: { event: 'UPDATE' | 'INSERT'; schema: 'public'; table: 'matches' | 'game_scores' },
      callback: (payload: { new: unknown }) => void
    ): LiveChannel;
    (
      type: 'system',
      filter: Record<string, never>,
      callback: (payload: { extension?: string; status?: string }) => void
    ): LiveChannel;
  };
  subscribe: (callback: (status: string) => void) => LiveChannel;
};

const MATCH_STATUSES: readonly string[] = ['waiting', 'live', 'done'] satisfies CourtMatchStatus[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function nullableNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' ? value : undefined;
}

/** 文字か null。列そのものが届いていない（undefined）古い形は null として扱い、それ以外の型は読み取れない（undefined）。 */
function nullableText(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : undefined;
}

/** `matches` の行を状態の変化に直す。読み取れない形なら null。 */
function toMatchChange(row: unknown): LiveChange | null {
  if (!isRecord(row)) return null;
  const { id, status, finished_at: finishedAt, max_game_count: maxGameCount } = row;
  // 古い形の通知（ending の無い行）は普通の終わり方として扱う
  const ending = typeof row.ending === 'string' ? row.ending : 'normal';
  const courtNumber = nullableNumber(row.court_number);
  const orderInCourt = nullableNumber(row.order_in_court);
  // 担当の列が無い古い形の通知は、担当なしとして扱う
  const scorerParticipantId = nullableText(row.scorer_participant_id);
  const scorerClaimedAt = nullableText(row.scorer_claimed_at);
  if (
    typeof id !== 'string' ||
    typeof status !== 'string' ||
    !MATCH_STATUSES.includes(status) ||
    courtNumber === undefined ||
    orderInCourt === undefined ||
    scorerParticipantId === undefined ||
    scorerClaimedAt === undefined ||
    typeof maxGameCount !== 'number' ||
    !(finishedAt === null || typeof finishedAt === 'string')
  ) {
    return null;
  }
  return {
    kind: 'match',
    matchId: id,
    status: status as CourtMatchStatus,
    courtNumber,
    orderInCourt,
    finishedAt,
    maxGameCount,
    ending,
    scorerParticipantId,
    scorerClaimedAt,
  };
}

/** `game_scores` の行を点の変化に直す。読み取れない形なら null。 */
function toScoreChange(row: unknown): LiveChange | null {
  if (!isRecord(row)) return null;
  const { match_id: matchId, game_number: gameNumber } = row;
  const { side_a_score: sideAScore, side_b_score: sideBScore } = row;
  // 時刻の無い古い形の通知は、点だけ当てる（担当の時刻は次の読み直しで追いつく）
  const savedAt = nullableText(row.updated_at);
  if (
    typeof matchId !== 'string' ||
    typeof gameNumber !== 'number' ||
    typeof sideAScore !== 'number' ||
    typeof sideBScore !== 'number' ||
    savedAt === undefined
  ) {
    return null;
  }
  return { kind: 'score', matchId, gameNumber, sideAScore, sideBScore, savedAt };
}

export type LiveHub = {
  /** 変化と接続の状態を受け取る。戻り値で受け取りをやめる。最後の 1 人が外れたら接続を止める。 */
  subscribe: (listener: Listener) => () => void;
};

export function createLiveHub(getClient: () => LiveClient): LiveHub {
  const listeners = new Set<Listener>();
  let client: LiveClient | null = null;
  let channel: LiveChannel | null = null;
  let state: LiveConnection = 'connecting';
  /** 接続を作るたびに増やす番号。接続の名前に入れる（下の start の説明）。 */
  let generation = 0;

  function emit(event: LiveHubEvent) {
    for (const listener of listeners) listener(event);
  }

  function start() {
    state = 'connecting';
    client = getClient();
    // 毎回別の名前で作る。Supabase は、同じ名前の接続が閉じている途中（離れる知らせへの返事待ち。
    // 電波が細いと数秒）だと新しく作らずにそれを返し、その接続は二度とつながらない。
    // 結果LIVE を離れてすぐ戻ったときに「自動更新が止まっています」が出続けてしまう。
    generation += 1;
    const current = client.channel(`courts-live-${generation}`);
    channel = current;

    const deliver =
      (toChange: (row: unknown) => LiveChange | null) => (payload: { new: unknown }) => {
        // 止めたあとに遅れて届いたものは捨てる
        if (channel !== current) return;
        const change = toChange(payload.new);
        if (change) emit({ type: 'change', change });
      };

    current
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'matches' },
        deliver(toMatchChange)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'game_scores' },
        deliver(toScoreChange)
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'game_scores' },
        deliver(toScoreChange)
      )
      .on('system', {}, (payload) => {
        // 止めたあとに遅れて届いたものは捨てる
        if (channel !== current) return;
        if (payload.extension !== 'postgres_changes') return;

        if (payload.status === 'ok') {
          // データベースの変化の購読が整ったのはここ。SUBSCRIBED（チャンネルに入れた返事）では
          // まだ整っておらず、そこで読み直すと、整うまでの変化（実測で 1.9 秒空くことがあった）を取りこぼす。
          // つなぎ直したときも同じく、ここで live に戻る。
          if (state !== 'live') {
            state = 'live';
            emit({ type: 'connection', state });
          }
          return;
        }
        markDown();
      })
      .subscribe((status) => {
        // 自分で止めたときの CLOSED を「途切れた」と取り違えない
        if (channel !== current) return;

        // SUBSCRIBED では live にしない（上の system を待つ）。つながっていない間は 'connecting' か 'down' のまま。
        if (status === 'SUBSCRIBED') return;

        // 途切れ・失敗・時間切れ。Supabase は自動でつなぎ直すので、つながれば SUBSCRIBED と system ok が再び来る。
        markDown();
      });

    // 続けて何度来ても、案内は 1 回だけ出す。
    function markDown() {
      if (state === 'down') return;
      state = 'down';
      emit({ type: 'connection', state });
    }
  }

  function stop() {
    const stopping = channel;
    channel = null;
    if (client && stopping) client.removeChannel(stopping);
    client = null;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        start();
      } else {
        // 途中から使い始めた人にも、いまの状態をすぐ伝える
        listener({ type: 'connection', state });
      }

      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
  };
}

/**
 * アプリ全体で 1 つの購読。
 * Supabase の型付きクライアントは、ここで使う部分（channel / on / subscribe / removeChannel）が
 * `LiveClient` の形と合うが、`on` が引数ごとに細かく型分けされていて TypeScript が同じ形と見なせない。
 */
export const appLiveHub: LiveHub = createLiveHub(
  () => getSupabaseBrowserClient() as unknown as LiveClient
);

type Handlers = {
  onChange: (change: LiveChange) => void;
  /**
   * つながった（開いて最初に・途切れてからつながり直した）。ここで 1 回だけ読み直す。
   * 購読は、つながる前に起きた変化を届けない。開いたときも、サーバーが読んでから
   * つながるまでの数秒（体育館の電波では 10 秒近く）に起きた変化は届かない。点は次の 1 点で
   * 追いつくが、試合の終了・始まり・取り消しは、そのコートの次の変化まで古いまま残り、
   * 終わった試合が「直し中」に化けたり、観戦者に始まった試合が「呼出中」のまま見えたりする。
   */
  onConnected: () => void;
};

/** 結果LIVE か進行表を開いている間だけ、変化を受け取る。離れたら止める。戻り値は接続の状態。 */
export function useLiveUpdates(handlers: Handlers, hub: LiveHub = appLiveHub): LiveConnection {
  const [connection, setConnection] = useState<LiveConnection>('connecting');

  const handleEvent = useEffectEvent((event: LiveHubEvent, becameLive: boolean) => {
    if (event.type === 'change') {
      handlers.onChange(event.change);
      return;
    }
    setConnection(event.state);
    if (becameLive) handlers.onConnected();
  });

  useEffect(() => {
    // 「つながった」は、この画面から見て live でなかったのが live になったとき。
    // 接続はアプリ全体で 1 本なので、途中から使い始めた画面には、いまの状態（live）が最初に届く。
    // その画面も、自分が読み込んでからつながるまでの変化は受け取っていないので、同じく読み直す。
    let live = false;
    return hub.subscribe((event) => {
      const becameLive = event.type === 'connection' && event.state === 'live' && !live;
      if (event.type === 'connection') live = event.state === 'live';
      handleEvent(event, becameLive);
    });
  }, [hub]);

  return connection;
}
