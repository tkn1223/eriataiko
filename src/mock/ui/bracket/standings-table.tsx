'use client';

import { teamBgClass } from '@/domain/class-labels';
import type { StandingRow, Team } from '@/mock/ui/bracket/types';

type Props = {
  teams: Team[];
  /** 順位の公開前は null。 */
  rows: StandingRow[] | null;
  /** 順位の①を数える段の名前（例: 団体戦）。列の名前に使う。 */
  stageName: string;
  /** 管理者にだけ見えている（参加者には公開前）。 */
  adminOnly?: boolean;
  /** 数える試合がすべて終わった。途中の同順位（始まる前は全チーム 1 位）にじゃんけんを案内しないため。 */
  isFinal: boolean;
};

function teamName(teams: Team[], teamNumber: number) {
  return teams.find((team) => team.number === teamNumber)?.name ?? '';
}

const HEAD_CELL = 'text-muted-ink py-1.5 text-[11px] font-semibold';
const NUMBER_CELL = 'tabular py-2 text-center text-[13px] font-bold';

/**
 * 順位表。試合が残っている間は「（暫定）」を付ける。順位 / チーム / 団体戦の勝ち / 試合の勝ち / 総得点 の 5 列。自分のチームの行だけ強調する。
 * 順位の公開前は、表の代わりに案内だけを出す（順位は閉会式まで伏せる）。
 */
export function StandingsTable({ teams, rows, stageName, adminOnly, isFinal }: Props) {
  if (rows === null) {
    return (
      <p className="court-card mb-3 rounded-[18px] p-3 text-center text-[14px] font-bold">
        順位は閉会式で発表します
      </p>
    );
  }

  const needsRockPaperScissors = isFinal && new Set(rows.map((row) => row.rank)).size < rows.length;

  return (
    <section className="court-card mb-3 rounded-[18px] p-3">
      <h2 className="section-title mb-2 text-[18px]">{isFinal ? '順位表' : '順位表（暫定）'}</h2>
      {adminOnly && (
        <p className="text-gold-ink bg-gold-soft mb-2 rounded-md px-2 py-1 text-[12px] font-bold">
          参加者にはまだ見えません
        </p>
      )}
      <div data-testid="standings-scroll">
        {/* 横に動かす枠は作らない。5 列は 375px（iPhone SE）でも枠に収まる */}
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-line border-b">
              <th scope="col" className={`${HEAD_CELL} text-left`}>
                順位
              </th>
              <th scope="col" className={`${HEAD_CELL} text-left`}>
                チーム
              </th>
              <th scope="col" className={`${HEAD_CELL} px-0.5 text-center`}>
                {`${stageName}の勝ち`}
              </th>
              <th scope="col" className={`${HEAD_CELL} px-0.5 text-center`}>
                試合の勝ち
              </th>
              <th scope="col" className={`${HEAD_CELL} text-center`}>
                総得点
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={row.teamNumber}
                data-testid={`standing-row-${row.teamNumber}`}
                className={`${index < rows.length - 1 ? 'border-line border-b border-dashed' : ''} ${
                  row.isSelf ? 'bg-self-row' : ''
                }`}
              >
                <td className="py-2 text-[15px] font-extrabold">{row.rank}</td>
                <td className="py-2 text-left">
                  <span className="flex items-center gap-1 text-[13px] font-bold break-all">
                    <span
                      aria-hidden="true"
                      className={`size-[10px] shrink-0 rounded-[2px] ${teamBgClass(row.teamNumber)}`}
                    />
                    {teamName(teams, row.teamNumber)}
                  </span>
                </td>
                <td className={NUMBER_CELL}>{row.stageWins}</td>
                <td className={NUMBER_CELL}>{row.matchWins}</td>
                <td className={NUMBER_CELL}>{row.totalPoints}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted-ink mt-[9px] text-[12px] leading-[1.65]">
        {`順位は ${stageName}の勝ち → 試合の勝ち → 総得点 → 直接対決 の順で決定`}
      </p>
      {needsRockPaperScissors && (
        <p className="text-muted-ink text-[12px] leading-[1.65]">
          同順位は会場のじゃんけんで決めます
        </p>
      )}
    </section>
  );
}
