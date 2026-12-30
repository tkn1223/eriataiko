'use client';

import { ChevronDownIcon } from '@/ui/icons';
import type { ShownPerson } from '@/ui/participants/filter-participants';

/**
 * 参加者 1 人ぶんの行。自己紹介を書いた人だけが押せて、すぐ下に開く（アコーディオン）。
 * 文は React の文字として出すので、タグや URL は書かれたとおりの文字になる。
 *
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 3）
 */
export function PersonRow({
  person,
  searching,
  open,
  onToggle,
}: {
  person: ShownPerson;
  searching: boolean;
  open: boolean;
  onToggle: (id: string) => void;
}) {
  const introductions = [
    { label: 'レベル感', text: person.levelComment },
    { label: '意気込み', text: person.enthusiasm },
  ].filter((item) => item.text);
  const panelId = `participant-introduction-${person.id}`;

  const rowClass = `px-1.5 py-[9px] text-[20px] leading-[28px] font-black [overflow-wrap:anywhere] ${
    person.isHit ? 'bg-gold-soft text-gold-ink' : searching ? 'text-icon-muted' : ''
  }`;
  // 色だけに頼らず、当たった人は mark で分かるようにする
  const name = person.isHit ? (
    <mark className="bg-transparent text-inherit">{person.name}</mark>
  ) : (
    person.name
  );

  if (introductions.length === 0) {
    return (
      <li data-testid="participant" className={rowClass}>
        {name}
      </li>
    );
  }

  return (
    <li data-testid="participant">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onToggle(person.id)}
        className={`flex min-h-11 w-full items-center gap-2 text-left ${rowClass}`}
      >
        <span className="min-w-0 flex-1">{name}</span>
        <ChevronDownIcon
          className={`text-icon-muted size-5 shrink-0 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id={panelId} hidden={!open} className="flex flex-col gap-2 px-1.5 pt-1 pb-3">
        {/* 枠は aria-controls の先なのでいつも置く。文は開いたときだけ描く（全員ぶんを HTML にも載せると、同じ文を 2 回送ることになる） */}
        {open &&
          introductions.map((item) => (
            <div key={item.label}>
              <h3 className="text-ink-2 text-[11px] font-black">{item.label}</h3>
              <p className="text-icon-muted text-[13px] leading-[20px] font-semibold [overflow-wrap:anywhere] whitespace-pre-line">
                {item.text}
              </p>
            </div>
          ))}
      </div>
    </li>
  );
}
