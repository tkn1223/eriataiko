'use client';

import { useState } from 'react';
import { teamBgClass } from '@/domain/class-labels';
import { ClassChip } from '@/ui/components/class-chip';
import { SearchIcon } from '@/ui/icons';
import { BackToBracket } from '@/ui/participants/back-to-bracket';
import {
  filterParticipants,
  NO_FILTER,
  type ShownGroup,
  type ShownSection,
} from '@/ui/participants/filter-participants';
import { PersonRow } from '@/ui/participants/person-row';
import { ParticipantsSubtitle } from '@/ui/participants/participants-subtitle';
import type { ParticipantsView } from '@/usecases/build-participants-view';

/**
 * 参加者一覧。見るだけの画面。自己紹介を書いた人は、名前を押すと下に開く。
 * 長い名前の人が多いので 1 人 1 行で、省略せず折り返す。
 *
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1・PR 3）
 */
export function ParticipantsPage({
  view,
  showBackToBracket = true,
}: {
  view: ParticipantsView;
  /** 参加者一覧だけを公開している時期は、戻る先（対戦表）がまだ見られないので出さない。 */
  showBackToBracket?: boolean;
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const result = filterParticipants(view.groups, filter);
  // 開いている人はここで覚える。行の側で持つと、絞り込みで行が消えたときに閉じてしまう
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const toggleOpen = (id: string) =>
    setOpenIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <main className="mx-auto max-w-md px-3 pt-1 pb-4">
      <ParticipantsSubtitle total={view.total} />
      {showBackToBracket && <BackToBracket />}

      {view.total === 0 ? (
        <p className="court-card mt-2 rounded-[18px] px-[14px] py-5 text-center text-[15px] font-black">
          参加者はまだ登録されていません
        </p>
      ) : (
        <>
          <div className="relative mt-1">
            <SearchIcon className="text-icon-muted pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2" />
            <input
              type="search"
              value={filter.query}
              onChange={(event) => setFilter({ ...filter, query: event.target.value })}
              placeholder="選手名で探す"
              aria-label="選手名で探す"
              // 16px より小さいと、iPhone は欄を押したときに画面を勝手に拡大する
              className="border-btn-line h-[46px] w-full rounded-xl border bg-white pr-3 pl-11 text-[16px] font-semibold shadow-[0_2px_4px_rgb(0_0_0/0.06)] placeholder:text-[#6f6a61]"
            />
          </div>

          <FilterButtons
            label="チームで絞り込む"
            options={view.teams.map((team) => ({
              id: team.id,
              name: team.name,
              dotClass: teamBgClass(team.teamNumber),
            }))}
            selectedId={filter.teamId}
            onSelect={(teamId) => setFilter({ ...filter, teamId })}
          />
          <FilterButtons
            label="部で絞り込む"
            options={view.divisions}
            selectedId={filter.divisionId}
            onSelect={(divisionId) => setFilter({ ...filter, divisionId })}
          />

          <div className="mt-1 flex items-center justify-between gap-2">
            {/* 読み上げは、あとから現れた入れ物を見落とすので、いつも置いて中身だけ変える */}
            <p role="status" className="min-w-0 text-[13px] font-semibold">
              {result.isActive &&
                (result.count === 0 ? (
                  '当てはまる人は見つかりませんでした'
                ) : (
                  <>
                    <span className="tabular text-[17px] font-black">{result.count}名</span>
                    {result.searching && ' 見つかりました'}
                  </>
                ))}
            </p>
            {result.isActive && (
              <button
                type="button"
                onClick={() => setFilter(NO_FILTER)}
                className="min-h-11 shrink-0 px-1 text-[13.5px] font-bold underline underline-offset-4"
              >
                すべて表示
              </button>
            )}
          </div>

          <div className="mt-1 flex flex-col gap-2.5">
            {result.groups.map((group) => (
              <GroupCard
                key={group.teamId ?? 'no-team'}
                group={group}
                searching={result.searching}
                showDivisions={view.divisions.length > 0}
                openIds={openIds}
                onToggle={toggleOpen}
              />
            ))}
          </div>
        </>
      )}
    </main>
  );
}

/** 1 つだけ選べるボタンの列。選んでいるものをもう一度押すと外れる。選ぶものが無ければ段ごと出さない。 */
function FilterButtons({
  label,
  options,
  selectedId,
  onSelect,
}: {
  label: string;
  options: { id: string; name: string; dotClass?: string }[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  if (options.length === 0) return null;

  return (
    <div role="group" aria-label={label} className="mt-2 flex flex-wrap gap-1.5">
      {options.map((option) => {
        const selected = option.id === selectedId;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(selected ? null : option.id)}
            className={`flex min-h-11 min-w-0 flex-1 basis-[76px] items-center justify-center gap-1.5 rounded-[11px] border-[1.5px] px-1.5 py-1 text-[13px] font-bold ${
              selected ? 'tab-on border-gold-line' : 'border-btn-line bg-white'
            }`}
          >
            {option.dotClass && (
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-sm ${option.dotClass}`}
              />
            )}
            <span className="min-w-0 [overflow-wrap:anywhere]">{option.name}</span>
          </button>
        );
      })}
    </div>
  );
}

type RowsProps = {
  searching: boolean;
  /** 部が決まる前は、部の札の列を作らない。 */
  showDivisions: boolean;
  openIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
};

function GroupCard({ group, ...rows }: RowsProps & { group: ShownGroup }) {
  return (
    <section data-testid="participant-group">
      {group.teamName !== null && (
        // 軍（チーム）の見出しはカードの外に置き、下へ送っても上の帯のすぐ下に残す（iPhone の設定画面と同じ形）。
        // カードの中に置くと、残っている間に角の丸みの外から下を流れるカードが見えてしまう。
        // 帯の幅は画面いっぱい（main の左右の余白ぶん外へ広げる）。60px は上の帯の高さ（副題あり。src/ui/app-shell.tsx）
        <div
          data-testid="participant-group-heading"
          className="bg-page sticky top-[calc(60px+env(safe-area-inset-top))] z-[1] -mx-3 flex items-center gap-2.5 px-[17px] pt-2.5 pb-2"
        >
          <span
            aria-hidden="true"
            className={`h-5 w-1.5 shrink-0 rounded-full ${teamBgClass(group.teamNumber)}`}
          />
          <h2 className="min-w-0 flex-1 text-[18px] font-black [overflow-wrap:anywhere]">
            {group.teamName}
          </h2>
          <span
            data-testid="participant-group-count"
            className="tabular text-icon-muted shrink-0 text-[13px] font-bold"
          >
            {group.count}名
          </span>
        </div>
      )}
      <div className="court-card divide-btn-line divide-y rounded-[18px] px-[14px] py-1">
        {group.sections.map((section) => (
          <SectionRows key={section.divisionId ?? 'no-division'} section={section} {...rows} />
        ))}
      </div>
    </section>
  );
}

function SectionRows({
  section,
  searching,
  showDivisions,
  openIds,
  onToggle,
}: RowsProps & { section: ShownSection }) {
  return (
    <div className="flex gap-2">
      {/* 幅は「初級」「１軍」のような全角 2 文字が 1 行に入る広さ。もっと長い部の名前は、名前の列を押し出さずに列の中で折り返す */}
      {showDivisions && (
        <div className="flex w-12 shrink-0 flex-col items-start pt-[11px] [overflow-wrap:anywhere]">
          {section.classLabel ? (
            <ClassChip classLabel={section.classLabel} large />
          ) : (
            <span className="text-icon-muted text-[11px] font-bold">{section.divisionName}</span>
          )}
        </div>
      )}
      <ul className="divide-line min-w-0 flex-1 divide-y">
        {section.people.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            searching={searching}
            open={openIds.has(person.id)}
            onToggle={onToggle}
          />
        ))}
      </ul>
    </div>
  );
}
