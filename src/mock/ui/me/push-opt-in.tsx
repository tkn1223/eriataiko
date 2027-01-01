'use client';

import { Button } from 'konsta/react';
import { useEffect, useState } from 'react';
import {
  decidePushOptInState,
  type PushEnvironment,
  type PushOptInState,
} from '@/mock/ui/me/push-opt-in-state';

/**
 * myページの一番下の「お知らせを受け取る」。
 *
 * 押すと スマホの許可画面 → 宛先を入口（`/api/push-subscriptions`）へ保存。
 * 実際にお知らせを送る仕組みはまだ無い（宛先を集めておくだけ）。
 * サービスワーカー（`/sw.js`）の登録もここで行う。画面の枠には手を入れない。
 * 仕様: docs/specs/2026-12-02-pwa.md
 */

const API_PATH = '/api/push-subscriptions';
const NETWORK_ERROR = 'ネットワークに繋がりませんでした。電波を確認してください。';

/** 公開鍵（base64url）をブラウザが求める形（バイト列）にする。 */
function publicKeyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// NEXT_PUBLIC_ の値は、この書き方（process.env.名前）のときだけ公開のときに埋め込まれる。
// 呼ぶたびに読むのは、テストで値を差し替えられるようにするため
function readPublicKey(): string {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
}

function isIosDevice(): boolean {
  // iPadOS は Mac と名乗るので、タッチの有無で見分ける
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isHomeScreenApp(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  // matchMedia が無い環境（古いブラウザ・テスト）でも落とさない
  return iosStandalone || (window.matchMedia?.('(display-mode: standalone)').matches ?? false);
}

/**
 * サービスワーカーを登録し、この端末がいま受け取る設定になっているかを調べる。
 * 登録に失敗したら投げる（「対応していない」とは別。開き直せば直ることが多い）。
 */
async function readEnvironment(): Promise<PushEnvironment> {
  const hasPublicKey = readPublicKey() !== '';
  const canUsePush =
    'serviceWorker' in navigator && typeof PushManager !== 'undefined' && 'Notification' in window;

  let isSubscribed = false;
  if (hasPublicKey && canUsePush) {
    // 古い sw.js を HTTP キャッシュに残さない（更新が届かなくなるのを防ぐ）
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    isSubscribed = (await registration.pushManager.getSubscription()) !== null;
  }

  return {
    hasPublicKey,
    isIos: isIosDevice(),
    isHomeScreenApp: isHomeScreenApp(),
    canUsePush,
    permission: canUsePush ? Notification.permission : 'default',
    isSubscribed,
  };
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const json = (await response.json().catch(() => ({}))) as { error?: string };
  return json.error ?? fallback;
}

export function PushOptIn() {
  // 端末の機能は画面を開いてからでないと分からない。それまでは見出しだけ出す
  // （サーバーが描く画面と最初の描画を一致させる）
  const [state, setState] = useState<PushOptInState | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readEnvironment()
      .then((environment) => {
        if (!cancelled) setState(decidePushOptInState(environment));
      })
      .catch((caught: unknown) => {
        console.error('[push] お知らせの準備に失敗しました', caught);
        // ボタンは出さず（押しても先へ進めない）、理由だけ出す
        if (!cancelled) setError('お知らせの準備に失敗しました。ページを開き直してください。');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function subscribe() {
    setError(null);
    setWorking(true);
    let browserSubscription: PushSubscription | null = null;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        // 「あとで」（default）なら設定の案内は出さず、ボタンのまま残して押し直せるようにする
        setState(permission === 'denied' ? 'permission-denied' : 'ready');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      browserSubscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKeyToBytes(readPublicKey()),
      });
      const response = await fetch(API_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(browserSubscription.toJSON()),
      });
      if (!response.ok) {
        // 端末だけ受け取る設定になった状態を残さない（次に開いたとき「設定済み」と誤って出るため）
        // 取り消しに失敗しても、入口が返した理由のほうを出す（下の catch で上書きさせない）
        await browserSubscription.unsubscribe().catch(() => false);
        setError(await readErrorMessage(response, 'お知らせの設定を保存できませんでした。'));
        return;
      }
      setState('subscribed');
    } catch (caught) {
      console.error('[push] 受け取りの設定に失敗しました', caught);
      await browserSubscription?.unsubscribe().catch(() => false);
      setError(
        caught instanceof TypeError
          ? NETWORK_ERROR
          : 'お知らせの設定に失敗しました。もう一度試してください。'
      );
    } finally {
      setWorking(false);
    }
  }

  async function unsubscribe() {
    setError(null);
    setWorking(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const browserSubscription = await registration.pushManager.getSubscription();
      if (browserSubscription) {
        const response = await fetch(API_PATH, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint: browserSubscription.endpoint }),
        });
        if (!response.ok) {
          // 入口で消せなかったのに端末側だけやめると、宛先が残ったまま戻せなくなる
          setError(await readErrorMessage(response, 'お知らせをやめられませんでした。'));
          return;
        }
        await browserSubscription.unsubscribe();
      }
      setState('ready');
    } catch (caught) {
      console.error('[push] 受け取りをやめられませんでした', caught);
      setError(
        caught instanceof TypeError
          ? NETWORK_ERROR
          : 'お知らせをやめられませんでした。もう一度試してください。'
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <section data-testid="push-opt-in" className="flex flex-col gap-2.5">
      <h2 className="section-title px-0.5 pt-1 text-[18px]">お知らせ</h2>

      {state === 'not-configured' && (
        <p className="text-ink-3 text-[14px] font-semibold">お知らせの準備ができていません</p>
      )}

      {state === 'unsupported' && (
        <p className="text-ink-3 text-[14px] font-semibold">
          このスマホ（ブラウザ）はお知らせの受け取りに対応していません
        </p>
      )}

      {state === 'needs-home-screen' && (
        <p className="text-ink-3 text-[14px] leading-relaxed font-semibold">
          iPhone では、ホーム画面に置くとお知らせを受け取れます。Safari
          の共有ボタン（四角から上向きの矢印）→「ホーム画面に追加」を押し、置いたアイコンから開き直してください。
        </p>
      )}

      {state === 'permission-denied' && (
        <p className="text-ink-3 text-[14px] leading-relaxed font-semibold">
          お知らせが許可されていません。スマホの設定から許可してください。
        </p>
      )}

      {state === 'ready' && (
        <>
          <p className="text-ink-3 text-[14px] font-semibold">
            試合のお知らせを、このスマホで受け取れるようにします。
          </p>
          <Button large rounded disabled={working} onClick={() => void subscribe()}>
            お知らせを受け取る
          </Button>
        </>
      )}

      {state === 'subscribed' && (
        <>
          <p className="text-[15px] font-bold">受け取る設定になっています</p>
          <Button large rounded outline disabled={working} onClick={() => void unsubscribe()}>
            やめる
          </Button>
        </>
      )}

      {error && (
        <p role="alert" className="text-live text-[13px] font-bold">
          {error}
        </p>
      )}
    </section>
  );
}
