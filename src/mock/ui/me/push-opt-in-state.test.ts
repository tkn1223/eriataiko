import { describe, expect, test } from 'vitest';
import { decidePushOptInState, type PushEnvironment } from '@/mock/ui/me/push-opt-in-state';

/** 受け取れる端末（Android の Chrome など）を基準に、1 つずつ崩して確かめる。 */
const capable: PushEnvironment = {
  hasPublicKey: true,
  isIos: false,
  isHomeScreenApp: false,
  canUsePush: true,
  permission: 'default',
  isSubscribed: false,
};

describe('お知らせの表示の決め方', () => {
  test('受け取れる端末で、まだ受け取っていなければ「ボタンを出す」', () => {
    expect(decidePushOptInState(capable)).toBe('ready');
  });

  test('受け取る設定になっていれば「やめる」を出す', () => {
    expect(decidePushOptInState({ ...capable, permission: 'granted', isSubscribed: true })).toBe(
      'subscribed'
    );
  });

  test('許可を断られていれば、設定から許可する案内を出す', () => {
    expect(decidePushOptInState({ ...capable, permission: 'denied' })).toBe('permission-denied');
  });

  test('iPhone でホーム画面に置いていなければ、置き方を出す（Safari の画面では受け取りの機能そのものが無い）', () => {
    expect(decidePushOptInState({ ...capable, isIos: true, canUsePush: false })).toBe(
      'needs-home-screen'
    );
  });

  test('iPhone でもホーム画面から開いていれば、ふつうに受け取れる', () => {
    expect(decidePushOptInState({ ...capable, isIos: true, isHomeScreenApp: true })).toBe('ready');
  });

  test('受け取りの機能が無い端末には、対応していないと出す', () => {
    expect(decidePushOptInState({ ...capable, canUsePush: false })).toBe('unsupported');
  });

  test('公開鍵が未設定なら、準備ができていないと出す（ほかの判定より先）', () => {
    expect(decidePushOptInState({ ...capable, hasPublicKey: false, permission: 'denied' })).toBe(
      'not-configured'
    );
  });
});
