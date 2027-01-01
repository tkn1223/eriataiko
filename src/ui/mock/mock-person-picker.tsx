'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { appScoreSyncStore } from '@/ui/courts/use-score-sync';
import type { Entrant, EnterTeam } from '@/ui/enter/entry-gate';

type Props = {
  entrants: Entrant[];
  teams: EnterTeam[];
  /** いま選んでいる人の playerId。観戦は 'viewer'、まだ選んでいなければ ''。 */
  selected: string;
};

const VIEWER = 'viewer';

/** 試し用の画面の上の「いまの自分」欄。選ぶと、その人として入り直して画面を読み直す。 */
export function MockPersonPicker({ entrants, teams, selected }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(value: string) {
    setError(null);
    setChosen(value);
    // 送れていない点を、選び直した人の名前で送らないように知らせる（entry-gate.tsx と同じ）
    appScoreSyncStore.beginEntrantChange();
    try {
      const res = await fetch('/api/mock/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          value === VIEWER ? { as: 'viewer' } : { as: 'player', playerId: value }
        ),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? '通信に失敗しました。');
        return;
      }
      const entrant = entrants.find((candidate) => candidate.playerId === value);
      appScoreSyncStore.endEntrantChange(entrant?.participantId ?? null);
      startTransition(() => router.refresh());
    } catch {
      setError('ネットワークに繋がりませんでした。電波を確認してください。');
    } finally {
      // 入り直せなかったとき。もう終わっていれば何もしない
      appScoreSyncStore.cancelEntrantChange();
      // transition の中の読み直しが終わるまでは pending が選んだ値を保つ
      startTransition(() => setChosen(null));
    }
  }

  const busy = chosen !== null || pending;

  return (
    <div className="mx-auto max-w-md px-3 pt-2.5">
      <label className="flex items-center gap-2 text-[13px] font-extrabold">
        <span className="shrink-0">いまの自分</span>
        <select
          value={chosen ?? selected}
          disabled={busy}
          onChange={(event) => void choose(event.target.value)}
          // 16px より小さいと、iPhone が押したときに画面を拡大する
          className="border-btn-line min-h-11 w-full min-w-0 flex-1 rounded-xl border bg-white px-3 text-[16px] font-bold disabled:opacity-50"
        >
          <option value="" disabled>
            名前を選んでください
          </option>
          <option value={VIEWER}>観戦（見るだけ）</option>
          {teams.map((team) => (
            <optgroup key={team.id} label={team.name}>
              {entrants
                .filter((entrant) => entrant.teamId === team.id)
                .map((entrant) => (
                  <option key={entrant.playerId} value={entrant.playerId}>
                    {`${entrant.name} #${entrant.playerNumber}`}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-live mt-1.5 text-[13px] font-bold">
          {error}
        </p>
      )}
    </div>
  );
}
