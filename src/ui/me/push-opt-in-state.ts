/**
 * myページの「お知らせを受け取る」に何を出すかの決め方。
 *
 * ブラウザの機能を直接見ずに、見た結果（`PushEnvironment`）だけを受け取る純粋な関数にしてある。
 * 端末ごとの違い（iPhone・許可を断られた・機能が無い）を、画面を動かさずにテストするため。
 * 仕様: docs/specs/2026-12-02-pwa.md
 */

export type PushEnvironment = {
  /** 公開鍵（NEXT_PUBLIC_VAPID_PUBLIC_KEY）が設定されているか */
  hasPublicKey: boolean;
  /** iPhone / iPad か */
  isIos: boolean;
  /** ホーム画面のアイコンから開いているか（ブラウザの画面ではない） */
  isHomeScreenApp: boolean;
  /** 受け取りに要る機能（サービスワーカー・Push・許可）が端末にあるか */
  canUsePush: boolean;
  permission: NotificationPermission;
  /** この端末がすでに受け取る設定になっているか */
  isSubscribed: boolean;
};

export type PushOptInState =
  | 'not-configured'
  | 'needs-home-screen'
  | 'unsupported'
  | 'permission-denied'
  | 'subscribed'
  | 'ready';

export function decidePushOptInState(environment: PushEnvironment): PushOptInState {
  if (!environment.hasPublicKey) return 'not-configured';
  // iPhone の Safari（ホーム画面に置く前）は受け取りの機能そのものが無い。
  // 「対応していない」ではなく「置けば使える」を伝えたいので、機能の有無より先に見る
  if (environment.isIos && !environment.isHomeScreenApp) return 'needs-home-screen';
  if (!environment.canUsePush) return 'unsupported';
  if (environment.permission === 'denied') return 'permission-denied';
  if (environment.isSubscribed) return 'subscribed';
  return 'ready';
}
