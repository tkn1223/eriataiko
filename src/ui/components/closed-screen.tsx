import NextLink from 'next/link';
import type { Screen } from '@/domain/release';
import { HourglassIcon } from '@/ui/icons';

const COPY: Record<Screen, { heading: string; message: string }> = {
  participants: {
    heading: '参加者一覧は公開前です',
    message: '準備ができしだい、ここに表示します。',
  },
  bracket: {
    heading: '対戦表は公開前です',
    message: 'チームの組み合わせは、準備ができしだいここに表示します。',
  },
  matches: {
    heading: '進行表は公開前です',
    message: '試合の順番とコートは、準備ができしだいここに表示します。',
  },
  courts: { heading: '試合速報は公開前です', message: '大会当日、試合の点数をここで見られます。' },
  me: { heading: 'myページは公開前です', message: '大会当日、自分の試合をここで確認できます。' },
};

/**
 * 公開前の画面を直接開いたとき（前に開いた画面が残っていた、公開前に戻した など）に出すもの。
 * 名前・組み合わせ・点は受け取らないので、ここから漏れることはない。
 */
export function ClosedScreen({
  screen,
  participantsReleased,
}: {
  screen: Screen;
  participantsReleased: boolean;
}) {
  const { heading, message } = COPY[screen];

  return (
    <div className="mx-auto max-w-md px-6 pt-16 pb-6 text-center">
      <HourglassIcon className="text-gold-line mx-auto size-14" />
      <h2 className="font-mincho mt-4 text-[19px] font-semibold">{heading}</h2>
      <p className="text-icon-muted mt-2 text-[13px] font-semibold text-balance">{message}</p>
      {/* メニューが無い時期でも戻れるように */}
      {participantsReleased && screen !== 'participants' && (
        <NextLink
          href="/participants"
          className="bg-ink mt-6 inline-flex min-h-12 items-center justify-center rounded-full px-6 text-[15px] font-extrabold text-white"
        >
          参加者一覧を見る
        </NextLink>
      )}
    </div>
  );
}
