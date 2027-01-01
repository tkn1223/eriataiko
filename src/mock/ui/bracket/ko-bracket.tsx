'use client';

import { teamBgClass, teamPanelClasses } from '@/domain/class-labels';
import type { Champion, CardStatus, KoBracketData, KoMatch, KoSlot } from '@/mock/ui/bracket/types';

type Props = {
  data: KoBracketData;
  /** 自分のチームの番号。決勝に自分のチームがいれば「自分のチーム」を添える。 */
  selfTeamNumber?: number;
};

/**
 * 決勝トーナメント。上から「決勝（優勝の札つき）→ 準決勝 2 つ → 3位決定戦」。
 *
 * 375px の画面に横に動かさず収まるよう、すべて縦に並べる（準決勝 2 つだけ横に並べ、
 * 決勝の箱の下から線でつなぐ）。優勝は決勝の箱の札 1 か所だけに出す。
 * 枠は、チームが入っていればチーム名（チーム色つき）、まだ空なら表に入っている空枠の名前
 * （「予選1位」など）を、登録した文字のまま出す。予選の結果から自動で埋めることはしない。
 * 対戦の数字は中の試合の勝ち数（終わった試合だけ）。
 */
export function KoBracket({ data, selfTeamNumber }: Props) {
  return (
    <div className="mb-3">
      <section className="court-card rounded-[18px] px-3 pt-3.5 pb-4">
        {!data.leagueFinished && (
          <p className="text-muted-ink mb-2.5 px-0.5 text-[12px] font-bold">
            組み合わせは{data.leagueName}終了後に確定します
          </p>
        )}

        <Stage title="決勝" />
        <VersusBox
          match={data.final}
          selfTeamNumber={selfTeamNumber}
          className="ko-final-box"
          champion={data.champion}
        />

        {/* 決勝の箱の下の真ん中から、左右の準決勝の箱の真ん中へ（下から上へ勝ち上がる形） */}
        <div aria-hidden="true" className="relative mx-[25%] h-[42px]">
          <div className="border-gold-connect absolute top-0 left-1/2 h-[21px] border-l-[1.5px]" />
          <div className="border-gold-connect absolute inset-x-0 top-[20px] h-[22px] rounded-t-[7px] border-[1.5px] border-b-0" />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <KoBox match={data.semifinals[0]} title="準決勝①" />
          <KoBox match={data.semifinals[1]} title="準決勝②" />
        </div>

        <div className="border-line mt-5 border-t pt-4">
          <Stage title="3位決定戦" />
          <VersusBox
            match={data.thirdPlace}
            selfTeamNumber={selfTeamNumber}
            className="border-[1.5px] border-[#c9c5be]"
          />
        </div>
      </section>
    </div>
  );
}

function Stage({ title }: { title: string }) {
  return (
    <h3 className="font-mincho after:bg-line mx-0.5 mb-3 flex items-center gap-2.5 text-[17px] font-black after:h-px after:flex-1">
      {title}
    </h3>
  );
}

/** 決勝の箱の上の真ん中の札。決まるまでは金の薄い地、決まったら黒地に白字。 */
function ChampionTag({ champion }: { champion: Champion }) {
  return (
    <div className="mb-3 flex justify-center">
      <span
        data-testid="ko-champion-box"
        className={`rounded-full px-3.5 py-[5px] text-[14px] font-black ${
          champion.decided ? 'bg-ink text-white' : 'bg-gold-soft text-gold-ink'
        }`}
      >
        {champion.decided ? `🏆 優勝 ${champion.teamName}` : '優勝 未確定'}
      </span>
    </div>
  );
}

/** 終わった一戦の勝者。まだ終わっていない・引き分け・数字が無いときは null。 */
function winnerOf(match: KoMatch): 'a' | 'b' | null {
  if (match.status !== 'done' || match.scoreA === undefined || match.scoreB === undefined) {
    return null;
  }
  if (match.scoreA > match.scoreB) return 'a';
  if (match.scoreB > match.scoreA) return 'b';
  return null;
}

const STATUS_TEXT: Record<CardStatus, string> = { done: '終了', live: '試合中', waiting: '試合前' };

/** 状態の札（丸い札）。試合中は緑、試合前・終了は灰色。 */
function StatusLabel({ status }: { status: CardStatus }) {
  if (status === 'live') return <LiveTag />;
  return (
    <span className="text-ink-3 rounded-full bg-[#ebe8e3] px-2.5 py-[3px] text-[12px] font-extrabold">
      {STATUS_TEXT[status]}
    </span>
  );
}

function LiveTag() {
  return (
    <span className="bg-status-live text-status-live-ink rounded-full px-2.5 py-[3px] text-[12px] font-extrabold">
      試合中
    </span>
  );
}

/** 準決勝の箱。上に名前と状態の札、下に 2 行。 */
function KoBox({ match, title }: { match: KoMatch; title: string }) {
  const winner = winnerOf(match);

  return (
    <div
      data-testid={`ko-match-${match.id}`}
      data-status={match.status}
      className={`overflow-hidden rounded-[14px] bg-white ${
        match.status === 'live' ? 'border-status-live-dot border-[1.5px]' : 'border-line border'
      }`}
    >
      <div className="bg-fill-row text-ink-3 flex min-h-[34px] items-center justify-between px-2 py-1.5 text-[12px]">
        <span>{title}</span>
        <StatusLabel status={match.status} />
      </div>
      <SlotRow
        slot={match.slotA}
        score={match.scoreA}
        scoreTestId="ko-score-a"
        winner={winner === 'a'}
        loser={winner === 'b'}
      />
      <div aria-hidden="true" className="border-line border-t" />
      <SlotRow
        slot={match.slotB}
        score={match.scoreB}
        scoreTestId="ko-score-b"
        winner={winner === 'b'}
        loser={winner === 'a'}
      />
    </div>
  );
}

function SlotRow({
  slot,
  score,
  scoreTestId,
  winner,
  loser,
}: {
  slot: KoSlot;
  score: number | undefined;
  scoreTestId: string;
  winner: boolean;
  loser: boolean;
}) {
  const nameClass = !slot.isDecided
    ? 'text-[13px] font-bold text-gray-400'
    : winner
      ? 'text-[15px] font-black'
      : loser
        ? 'text-[15px] font-bold text-gray-500'
        : 'text-[15px] font-bold';

  return (
    <div
      className={`flex min-h-[46px] items-center gap-1.5 px-2.5 ${winner ? 'bg-gold-soft' : ''}`}
    >
      {slot.isDecided && (
        <span
          aria-hidden="true"
          data-testid="ko-team-dot"
          className={`size-[9px] shrink-0 rounded-[2px] ${teamBgClass(slot.teamNumber ?? null)}`}
        />
      )}
      <span className={`min-w-0 flex-1 break-words ${nameClass}`}>{slot.label}</span>
      {score !== undefined && (
        <span
          data-testid={scoreTestId}
          className={`tabular shrink-0 text-[22px] font-black ${loser ? 'text-gray-500' : ''}`}
        >
          {score}
        </span>
      )}
    </div>
  );
}

/**
 * 決勝・3位決定戦の箱。左の枠・真ん中・右の枠。真ん中は点数「A-B」（折り返さない）か「VS」。
 * 左右は上寄せ（色の線の高さをそろえる）、真ん中だけ縦の中央。
 */
function VersusBox({
  match,
  selfTeamNumber,
  className,
  champion,
}: {
  match: KoMatch;
  selfTeamNumber?: number;
  className: string;
  champion?: Champion;
}) {
  const winner = winnerOf(match);
  const hasScore = match.scoreA !== undefined && match.scoreB !== undefined;

  return (
    <div
      data-testid={`ko-match-${match.id}`}
      data-status={match.status}
      className={`rounded-2xl px-2.5 pt-3 pb-3.5 ${className}`}
    >
      {champion && <ChampionTag champion={champion} />}
      {match.status === 'live' && (
        <div className="mb-2.5 flex justify-end">
          <LiveTag />
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-x-1.5 text-center">
        <VersusSide
          slot={match.slotA}
          winner={winner === 'a'}
          loser={winner === 'b'}
          selfTeamNumber={selfTeamNumber}
        />
        {hasScore ? (
          <div className="tabular self-center px-1 text-[28px] leading-none font-black tracking-[-1px] whitespace-nowrap">
            <span data-testid="ko-score-a">{match.scoreA}</span>
            <span>-</span>
            <span data-testid="ko-score-b">{match.scoreB}</span>
          </div>
        ) : (
          <div className="self-center px-1 text-[22px] leading-none font-black tracking-[1px] text-[#a49e93]">
            VS
          </div>
        )}
        <VersusSide
          slot={match.slotB}
          winner={winner === 'b'}
          loser={winner === 'a'}
          selfTeamNumber={selfTeamNumber}
        />
      </div>
    </div>
  );
}

function VersusSide({
  slot,
  winner,
  loser,
  selfTeamNumber,
}: {
  slot: KoSlot;
  winner: boolean;
  loser: boolean;
  selfTeamNumber?: number;
}) {
  if (!slot.isDecided) {
    return (
      <span className="bg-fill-row min-w-0 rounded-xl px-1.5 py-[13px] text-[13px] font-bold break-words text-gray-500">
        {slot.label}
      </span>
    );
  }

  const panel = teamPanelClasses(slot.teamNumber ?? null);
  const isSelf = slot.teamNumber !== undefined && slot.teamNumber === selfTeamNumber;
  // 負けた側はチーム色の文字をやめて薄い字にする（準決勝の箱と同じ見え方。上の色の線は残す）
  const nameColor = loser ? 'text-gray-500' : panel.text;

  return (
    <div className={`min-w-0 border-t-[3px] pt-2 ${panel.border}`}>
      <span
        className={`block text-[15px] break-words ${winner ? 'font-black' : 'font-bold'} ${nameColor}`}
      >
        {slot.label}
      </span>
      {isSelf && (
        <small className="text-gold-ink mt-[3px] block text-[11px] font-semibold">
          自分のチーム
        </small>
      )}
    </div>
  );
}
