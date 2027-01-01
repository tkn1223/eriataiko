'use client';

import { useState } from 'react';
import { BracketSubtitle } from '@/mock/ui/bracket/bracket-subtitle';
import { CardDetailSheet } from '@/mock/ui/bracket/card-detail-sheet';
import { KoBracket } from '@/mock/ui/bracket/ko-bracket';
import { LeagueMatrix } from '@/mock/ui/bracket/league-matrix';
import { ParticipantsLink } from '@/mock/ui/bracket/participants-link';
import type {
  BracketStage,
  KoBracketView,
  LeagueCard,
  StandingRow,
  Team,
} from '@/mock/ui/bracket/types';
import { StandingsTable } from '@/mock/ui/bracket/standings-table';

type Props = {
  teams: Team[];
  leagueCards: LeagueCard[];
  /** 段（並び順）。総当たりの段ごとにタブを出す。 */
  stages: BracketStage[];
  /** 最初に開くタブの段。 */
  currentStageId: string | null;
  /** 順位の公開前は null（星取表も勝ち負けを出さない）。 */
  standings: StandingRow[] | null;
  /** 順位の①を数える段の名前。 */
  standingsStageName: string;
  /** 管理者にだけ見えている（参加者には公開前）。 */
  standingsAdminOnly?: boolean;
  /** 順位に数える試合がすべて終わった。 */
  standingsFinal: boolean;
  /** 自分のチームの番号。観戦者・チームに入っていない人は無い。 */
  selfTeamNumber?: number;
  koBracket: KoBracketView;
  /** 読む上限を超えて、星取表や順位が出しきれていないかもしれない。 */
  truncated: boolean;
  /** 一番上の「参加者一覧 ◯名」。読めなかったら null。 */
  participantCount: number | null;
  /** 参加者一覧が公開前なら、入口ごと出さない。 */
  showParticipantsLink?: boolean;
};

/**
 * 対戦表画面。
 *
 * 表示だけを担当する。データの出どころは知らない
 * （読むのは `src/db/bracket.ts`、画面の形に組むのは `src/usecases/build-bracket-view.ts`）。
 */
export function BracketPage({
  teams,
  leagueCards,
  stages,
  currentStageId,
  standings,
  standingsStageName,
  standingsAdminOnly,
  standingsFinal,
  selfTeamNumber,
  koBracket,
  truncated,
  participantCount,
  showParticipantsLink = true,
}: Props) {
  // トーナメントの段は、いくつあっても勝ち上がり表は 1 つなのでタブも 1 つ
  const knockoutStage = stages.find((stage) => stage.format === 'knockout');
  const tabs = stages.filter((stage) => stage.format === 'league' || stage === knockoutStage);
  const [selectedStageId, setSelectedStageId] = useState(currentStageId);
  const stage = tabs.find((candidate) => candidate.id === selectedStageId) ?? tabs[0];
  const [selectedCard, setSelectedCard] = useState<LeagueCard | null>(null);

  const selfTeamName = teams.find((team) => team.number === selfTeamNumber)?.name;

  return (
    <div className="mx-auto max-w-md px-3 pt-3 pb-4">
      {showParticipantsLink && <ParticipantsLink count={participantCount} />}

      <BracketSubtitle
        stageName={stage?.name ?? ''}
        finishedCount={stage?.finishedCount ?? 0}
        totalCount={stage?.totalCount ?? 0}
      />

      {truncated && (
        <p
          role="alert"
          className="text-live mb-[14px] rounded-[10px] bg-red-100 px-3 py-2 text-[12px] font-extrabold"
        >
          試合の数が多すぎて、出しきれていない対戦があるかもしれません。運営の方に知らせてください。
        </p>
      )}

      {tabs.length > 1 && (
        <div className="bg-fill-tabs mb-3.5 grid auto-cols-fr grid-flow-col gap-1 rounded-[14px] p-1">
          {tabs.map((tab) => (
            <TabButton
              key={tab.id}
              label={tab.name}
              active={tab.id === stage?.id}
              onClick={() => setSelectedStageId(tab.id)}
            />
          ))}
        </div>
      )}

      {stage?.format === 'knockout' ? (
        <KoBracketOrNotice view={koBracket} selfTeamNumber={selfTeamNumber} />
      ) : (
        stage && (
          <LeagueMatrix
            stageName={stage.name}
            teams={teams}
            cards={leagueCards.filter((card) => card.stageId === stage.id)}
            onSelectCard={setSelectedCard}
            selfTeamNumber={selfTeamNumber}
            selfTeamName={selfTeamName}
            resultsHidden={standings === null}
          />
        )
      )}

      {/* 順位は段ごとではなく大会で 1 つなので、どのタブでもいちばん下に出す */}
      <StandingsTable
        teams={teams}
        rows={standings}
        stageName={standingsStageName}
        adminOnly={standingsAdminOnly}
        isFinal={standingsFinal}
      />

      <CardDetailSheet
        stageName={stage?.name ?? ''}
        card={selectedCard}
        teams={teams}
        selfTeamNumber={selfTeamNumber}
        onClose={() => setSelectedCard(null)}
      />
    </div>
  );
}

/** 勝ち上がり表を出せないときの案内。真っ白のままだと「壊れている？」と思われるため。 */
function KoBracketOrNotice({
  view,
  selfTeamNumber,
}: {
  view: KoBracketView;
  selfTeamNumber?: number;
}) {
  if (view.kind === 'ready') return <KoBracket data={view.data} selfTeamNumber={selfTeamNumber} />;

  return (
    <p className="court-card mb-3 rounded-[18px] p-3 text-[14px] font-bold">{koNoticeText(view)}</p>
  );
}

function koNoticeText(view: Exclude<KoBracketView, { kind: 'ready' }>): string {
  switch (view.kind) {
    case 'not-registered':
      return '決勝トーナメントの組み合わせはまだありません';
    case 'unexpected-shape':
      return `決勝トーナメントの組み合わせが、想定と違う形で登録されています（対戦が ${view.matchupCount} 件）。運営の方に知らせてください。`;
    case 'duplicate-sort-order':
      return '決勝トーナメントの組み合わせが、想定と違う形で登録されています（対戦の並び順が重なっています）。運営の方に知らせてください。';
  }
}

function TabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 min-w-0 rounded-[11px] border px-1 text-[13px] font-bold break-words ${
        active ? 'tab-on border-gold-line' : 'text-ink-3 border-transparent'
      }`}
    >
      {label}
    </button>
  );
}
