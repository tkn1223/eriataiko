'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  isReleased,
  releaseChangeError,
  type ReleaseState,
  type ReleaseTarget,
} from '@/domain/release';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { LogOutIcon } from '@/ui/icons';

const ITEMS: { target: ReleaseTarget; label: string; description: string }[] = [
  { target: 'participants', label: '参加者一覧', description: 'チームと部ごとの名前' },
  { target: 'draw', label: '組み合わせ', description: '進行表と対戦表' },
  { target: 'entry', label: '当日の入場', description: '入場画面・試合速報・myページ・点の入力' },
  { target: 'standings', label: '順位', description: '順位表と、対戦表の勝ち負け' },
];

/** 押せない理由。画面では押せないこと自体が分かるので、どうすれば押せるかを書く。 */
function lockedNote(release: ReleaseState, target: ReleaseTarget): string | null {
  if (releaseChangeError(release, target, !isReleased(release, target)) === null) return null;
  if (target !== 'draw') return '「組み合わせ」を公開すると、選べるようになります';
  const blocker = release.standingsReleased ? '順位' : '当日の入場';
  return `「${blocker}」を公開している間は、公開前に戻せません`;
}

const NETWORK_ERROR = 'ネットワークに繋がりませんでした。電波を確認してください。';

/**
 * 公開の設定。切り替えを押すと確認が出る。
 *
 * 表示はいつもサーバーから受け取った状態で、押した側では先に動かさない
 * （失敗したときに「公開できたつもり」にならないように）。
 */
export function ReleaseSettings({ release }: { release: ReleaseState }) {
  const router = useRouter();
  const [asking, setAsking] = useState<ReleaseTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const working = busy || pending;

  const askingItem = ITEMS.find((item) => item.target === asking);
  const publishing = asking !== null && !isReleased(release, asking);

  function close() {
    setAsking(null);
    setError(null);
  }

  /** 失敗の理由を返す。成功は null。 */
  async function send(url: string, init: RequestInit): Promise<string | null> {
    try {
      const res = await fetch(url, init);
      if (res.ok) return null;
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return json.error ?? '通信に失敗しました。';
    } catch {
      return NETWORK_ERROR;
    }
  }

  async function change() {
    if (!asking) return;
    setError(null);
    setBusy(true);
    const failure = await send('/api/admin/releases', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: asking, released: publishing }),
    });
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    // 下のメニューは外枠にあるので、画面ごと描き直す
    startTransition(() => {
      close();
      router.refresh();
    });
  }

  async function logout() {
    setError(null);
    setBusy(true);
    const failure = await send('/api/admin/session', { method: 'DELETE' });
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    startTransition(() => {
      router.replace('/');
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-md px-3 pt-3 pb-4">
      <section className="court-card rounded-[18px] px-[14px] py-3">
        <h2 className="font-mincho border-btn-line border-b pb-2 text-[17px] font-semibold">
          公開の設定
        </h2>
        <ul className="divide-line divide-y">
          {ITEMS.map(({ target, label, description }) => {
            const on = isReleased(release, target);
            const note = lockedNote(release, target);
            const locked = note !== null;
            return (
              <li key={target} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[15px] font-black">
                    {label}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        on ? 'bg-green-100 text-green-800' : 'bg-gold-soft text-gold-ink'
                      }`}
                    >
                      {on ? '公開中' : '公開前'}
                    </span>
                  </p>
                  <p className="text-icon-muted mt-0.5 text-[12px] font-semibold">{description}</p>
                  {locked && (
                    <p className="text-icon-muted mt-0.5 text-[12px] font-semibold">{note}</p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={label}
                  disabled={locked || working}
                  onClick={() => setAsking(target)}
                  className="flex min-h-11 shrink-0 items-center disabled:opacity-40"
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-[30px] w-[52px] items-center rounded-full p-0.5 ${
                      on ? 'justify-end bg-green-600' : 'justify-start bg-gray-300'
                    }`}
                  >
                    <span className="size-[26px] rounded-full bg-white shadow" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <NextLink
        href="/mock"
        className="court-card mt-3 flex min-h-14 items-center gap-3 rounded-[18px] px-[14px] py-3"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-black">試し用の画面</span>
          <span className="text-icon-muted mt-0.5 block text-[12px] font-semibold">
            架空の大会で、入場から点の入力まで試せます
          </span>
        </span>
        <span aria-hidden="true" className="text-icon-muted shrink-0 text-[20px] font-bold">
          ›
        </span>
      </NextLink>

      <div className="pt-5 text-center">
        <button
          type="button"
          disabled={working}
          onClick={() => void logout()}
          className="text-icon-muted inline-flex min-h-11 items-center gap-1.5 px-3 text-[13px] font-bold underline underline-offset-4 disabled:opacity-50"
        >
          <LogOutIcon className="size-4" />
          ログアウト
        </button>
        {error && asking === null && (
          <p role="alert" className="text-live mt-2 text-[13px] font-bold">
            {error}
          </p>
        )}
      </div>

      <BottomSheet
        open={askingItem !== undefined}
        labelledBy="release-confirm-heading"
        header={
          <h2 id="release-confirm-heading" className="text-[17px] font-black">
            {askingItem?.label}を{publishing ? '公開しますか？' : '公開前に戻しますか？'}
          </h2>
        }
        onClose={close}
      >
        <p className="text-muted-ink text-[13px]">
          {publishing
            ? '公開すると、URL を知っている人は誰でも見られます。'
            : '参加者の画面には表示されなくなります。'}
        </p>
        {error && (
          <p role="alert" className="text-live mt-3 text-[13px] font-bold">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={working}
          onClick={() => void change()}
          className="bg-ink mt-4 min-h-12 w-full rounded-xl text-[15px] font-extrabold text-white disabled:opacity-50"
        >
          {publishing ? '公開する' : '公開前に戻す'}
        </button>
      </BottomSheet>
    </div>
  );
}
