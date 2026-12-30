import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AdminLogin } from '@/ui/admin/admin-login';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  refresh.mockReset();
  fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const open = () => fireEvent.click(screen.getByRole('button', { name: '管理者ログイン' }));
const submit = (value: string) => {
  fireEvent.change(screen.getByPlaceholderText('管理者用の暗証番号'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'ログイン' }));
};

describe('管理者ログイン', () => {
  test('押すとシートが出て、暗証番号の欄は伏せ字ではない', () => {
    render(<AdminLogin />);
    open();

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('管理者用の暗証番号')).toHaveAttribute('type', 'text');
  });

  test('ログインできたら、画面と下のメニューを描き直す', async () => {
    render(<AdminLogin />);
    open();
    submit('がんばれ2027');

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/session',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ passcode: 'がんばれ2027' }),
      })
    );
  });

  test('断られたら日本語の理由を出す', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response(JSON.stringify({ error: '暗証番号が違います。' }), { status: 401 })
    );
    render(<AdminLogin />);
    open();
    submit('x');

    expect(await screen.findByRole('alert')).toHaveTextContent('暗証番号が違います。');
    expect(refresh).not.toHaveBeenCalled();
  });
});
