import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PushOptIn } from '@/mock/ui/me/push-opt-in';

/**
 * ブラウザの「お知らせ」まわり（サービスワーカー・許可・購読）は jsdom に無いので偽物を置く。
 * 偽物にするのは端末の機能と通信だけ。表示の分岐は本物。
 */
const ENDPOINT = 'https://push.example.test/device-1';

type Fake = {
  subscription: { endpoint: string; toJSON: () => unknown; unsubscribe: ReturnType<typeof vi.fn> };
  existing: boolean;
  permission: NotificationPermission;
  requestedPermission: NotificationPermission;
};

let fake: Fake;
const fetchMock = vi.fn();

function installCapableBrowser(over: Partial<Fake> = {}) {
  fake = {
    subscription: {
      endpoint: ENDPOINT,
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'k', auth: 'a' } }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    },
    existing: false,
    permission: 'default',
    requestedPermission: 'granted',
    ...over,
  };
  let current: Fake['subscription'] | null = fake.existing ? fake.subscription : null;
  const registration = {
    pushManager: {
      getSubscription: async () => current,
      subscribe: vi.fn(async () => {
        current = fake.subscription;
        return fake.subscription;
      }),
    },
  };
  fake.subscription.unsubscribe.mockImplementation(async () => {
    current = null;
    return true;
  });
  vi.stubGlobal('Notification', {
    get permission() {
      return fake.permission;
    },
    requestPermission: vi.fn(async () => {
      fake.permission = fake.requestedPermission;
      return fake.requestedPermission;
    }),
  });
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    },
  });
}

function setUserAgent(userAgent: string) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
}

beforeEach(() => {
  vi.stubEnv(
    'NEXT_PUBLIC_VAPID_PUBLIC_KEY',
    'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'
  );
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as never;
  installCapableBrowser();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  setUserAgent('Mozilla/5.0 (X11; Linux x86_64)');
});

describe('myページの「お知らせを受け取る」', () => {
  test('まだ受け取っていなければ「お知らせを受け取る」ボタンが出る', async () => {
    render(<PushOptIn />);
    expect(await screen.findByRole('button', { name: 'お知らせを受け取る' })).toBeInTheDocument();
  });

  test('押すと許可を聞き、宛先を入口へ送り、「受け取る設定になっています」と「やめる」が出る', async () => {
    render(<PushOptIn />);

    fireEvent.click(await screen.findByRole('button', { name: 'お知らせを受け取る' }));

    expect(await screen.findByText('受け取る設定になっています')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'やめる' })).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/push-subscriptions');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ endpoint: ENDPOINT, keys: { p256dh: 'k', auth: 'a' } });
  });

  test('許可を断られたら、スマホの設定から許可する案内を日本語で出す', async () => {
    installCapableBrowser({ requestedPermission: 'denied' });
    render(<PushOptIn />);

    fireEvent.click(await screen.findByRole('button', { name: 'お知らせを受け取る' }));

    expect(await screen.findByText(/スマホの設定から許可してください/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('すでに許可を断っている端末では、最初から設定の案内が出る', async () => {
    installCapableBrowser({ permission: 'denied' });
    render(<PushOptIn />);
    expect(await screen.findByText(/スマホの設定から許可してください/)).toBeInTheDocument();
  });

  test('保存に失敗したら、入口が返した日本語の理由を出し、受け取る設定にはならない', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'お知らせの設定を保存できませんでした。' }), {
        status: 500,
      })
    );
    render(<PushOptIn />);

    fireEvent.click(await screen.findByRole('button', { name: 'お知らせを受け取る' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'お知らせの設定を保存できませんでした。'
    );
    expect(screen.queryByText('受け取る設定になっています')).not.toBeInTheDocument();
    // 端末だけ受け取る設定になった状態を残さない（次に開いたとき「設定済み」と誤って出さないため）
    expect(fake.subscription.unsubscribe).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'お知らせを受け取る' })).toBeInTheDocument();
  });

  test('通信できないときも、日本語の理由を出す', async () => {
    fetchMock.mockRejectedValue(new TypeError('network'));
    render(<PushOptIn />);

    fireEvent.click(await screen.findByRole('button', { name: 'お知らせを受け取る' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/電波/);
  });

  test('受け取る設定になっている端末では「やめる」を押すと宛先を消して、ボタンが戻る', async () => {
    installCapableBrowser({ existing: true, permission: 'granted' });
    render(<PushOptIn />);

    fireEvent.click(await screen.findByRole('button', { name: 'やめる' }));

    expect(await screen.findByRole('button', { name: 'お知らせを受け取る' })).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/push-subscriptions');
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body)).toEqual({ endpoint: ENDPOINT });
    expect(fake.subscription.unsubscribe).toHaveBeenCalled();
  });

  test('iPhone でホーム画面に置いていなければ、ボタンの代わりにホーム画面への置き方が出る', async () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.stubGlobal('PushManager', undefined);
    render(<PushOptIn />);

    expect(await screen.findByText(/共有ボタン/)).toBeInTheDocument();
    expect(screen.getByText(/ホーム画面に追加/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'お知らせを受け取る' })).not.toBeInTheDocument();
  });

  test('受け取りに対応していない端末には、対応していないと出す', async () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    render(<PushOptIn />);
    expect(await screen.findByText(/対応していません/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'お知らせを受け取る' })).not.toBeInTheDocument();
  });

  test('受け口（sw.js）の登録に失敗したら、「対応していない」ではなく開き直す案内を日本語で出す', async () => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register: vi.fn().mockRejectedValue(new Error('register failed')) },
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<PushOptIn />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/開き直してください/);
    expect(screen.queryByText(/対応していません/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'お知らせを受け取る' })).not.toBeInTheDocument();
    consoleError.mockRestore();
  });

  test('公開鍵が未設定なら、ボタンを出さずに「お知らせの準備ができていません」と出す', async () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', '');
    render(<PushOptIn />);
    expect(await screen.findByText('お知らせの準備ができていません')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'お知らせを受け取る' })).not.toBeInTheDocument();
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });
});
