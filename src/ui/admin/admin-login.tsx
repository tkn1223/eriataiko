'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GearIcon, LockIcon } from '@/ui/icons';

/** 画面の一番下に置く、小さな入口の見た目。指で押すので高さは 44px 取る。 */
const SMALL_LINK =
  'text-icon-muted inline-flex min-h-11 items-center gap-1.5 px-3 text-[13px] font-bold underline underline-offset-4';

/** 「管理者ログイン」。押すと下からシートが出て、管理者用の暗証番号を入れる。 */
export function AdminLogin() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const working = busy || pending;

  function close() {
    setOpen(false);
    setPasscode('');
    setError(null);
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? '通信に失敗しました。');
        return;
      }
      // 下のメニューと［管理］は外枠にあるので、画面ごと描き直す
      startTransition(() => {
        close();
        router.refresh();
      });
    } catch {
      setError('ネットワークに繋がりませんでした。電波を確認してください。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pt-6 pb-2 text-center">
      <button type="button" onClick={() => setOpen(true)} className={SMALL_LINK}>
        <LockIcon className="size-4" />
        管理者ログイン
      </button>

      <BottomSheet
        open={open}
        labelledBy="admin-login-heading"
        header={
          <h2 id="admin-login-heading" className="text-left text-[17px] font-black">
            管理者ログイン
          </h2>
        }
        onClose={close}
      >
        <form onSubmit={login} className="text-left">
          <p className="text-muted-ink text-[13px]">管理者用の暗証番号を入力してください。</p>
          <input
            // 伏せ字にしない。端末によっては伏せ字の欄で日本語入力が切られる
            type="text"
            placeholder="管理者用の暗証番号"
            aria-label="管理者用の暗証番号"
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            // 16px より小さいと iPhone が勝手に画面を拡大する
            className="border-hairline focus:border-ink focus:outline-ink/30 mt-3 min-h-12 w-full rounded-xl border px-3 text-[16px] focus:outline-2"
          />
          {error && (
            <p role="alert" className="text-live mt-3 text-[13px] font-bold">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={working}
            className="bg-ink mt-4 min-h-12 w-full rounded-xl text-[15px] font-extrabold text-white disabled:opacity-50"
          >
            ログイン
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}

/** 上の帯が無い入場画面で、ログイン中に「管理者ログイン」の場所へ出す。 */
export function AdminSettingsLink() {
  return (
    <div className="pt-6 pb-2 text-center">
      <NextLink href="/admin/releases" className={SMALL_LINK}>
        <GearIcon className="size-4" />
        公開の設定
      </NextLink>
    </div>
  );
}
