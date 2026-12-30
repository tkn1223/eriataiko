import NextLink from 'next/link';

/** 参加者一覧は下のメニューに無いので、戻る道を画面の中に置く。 */
export function BackToBracket() {
  return (
    <NextLink
      href="/bracket"
      className="text-ink-2 inline-flex min-h-11 items-center gap-1 pr-3 text-[14.5px] font-bold"
    >
      <span aria-hidden="true" className="text-[20px] leading-none">
        ‹
      </span>
      対戦表
    </NextLink>
  );
}
