import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReleaseSettings } from '@/ui/admin/release-settings';

const refresh = vi.fn();
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, replace }) }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  refresh.mockReset();
  replace.mockReset();
  fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const view = (
  participantsReleased: boolean,
  drawReleased: boolean,
  entryReleased: boolean,
  standingsReleased = false
) =>
  render(
    <ReleaseSettings
      release={{ participantsReleased, drawReleased, entryReleased, standingsReleased }}
    />
  );
const toggle = (name: string) => screen.getByRole('switch', { name });

describe('公開の設定', () => {
  test('4 つの切り替えが、いまの状態で出る', () => {
    view(true, false, false);

    expect(toggle('参加者一覧')).toHaveAttribute('aria-checked', 'true');
    expect(toggle('組み合わせ')).toHaveAttribute('aria-checked', 'false');
    expect(toggle('当日の入場')).toHaveAttribute('aria-checked', 'false');
    expect(toggle('順位')).toHaveAttribute('aria-checked', 'false');
  });

  test('試し用の画面（/mock）へ行ける', () => {
    view(true, false, false);

    expect(screen.getByRole('link', { name: /試し用の画面/ })).toHaveAttribute('href', '/mock');
  });

  test('「順位」は「組み合わせ」を公開してからでないと押せない', () => {
    view(true, false, false);
    expect(toggle('順位')).toBeDisabled();
  });

  test('「順位」が公開中の間は「組み合わせ」を戻せず、その理由が出る', () => {
    view(true, true, false, true);
    expect(toggle('組み合わせ')).toBeDisabled();
    expect(screen.getByText('「順位」を公開している間は、公開前に戻せません')).toBeInTheDocument();
  });

  test('「順位」を公開すると送る中身', async () => {
    view(true, true, false);
    fireEvent.click(toggle('順位'));
    fireEvent.click(screen.getByRole('button', { name: '公開する' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/releases',
      expect.objectContaining({ body: JSON.stringify({ target: 'standings', released: true }) })
    );
  });

  test('「当日の入場」は「組み合わせ」を公開してからでないと押せない', () => {
    view(true, false, false);
    expect(toggle('当日の入場')).toBeDisabled();
  });

  test('「当日の入場」が公開中の間は「組み合わせ」を戻せない', () => {
    view(true, true, true);
    expect(toggle('組み合わせ')).toBeDisabled();
    expect(toggle('当日の入場')).toBeEnabled();
  });

  test('押すと確認が出て、「公開する」で送り、描き直す', async () => {
    view(true, false, false);
    fireEvent.click(toggle('組み合わせ'));

    const dialog = screen.getByRole('dialog', { name: '組み合わせを公開しますか？' });
    expect(dialog).toHaveTextContent('公開すると、URL を知っている人は誰でも見られます。');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '公開する' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/releases',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ target: 'draw', released: true }),
      })
    );
  });

  test('公開前に戻すときの確認', () => {
    view(true, false, false);
    fireEvent.click(toggle('参加者一覧'));

    expect(screen.getByRole('dialog')).toHaveTextContent('参加者の画面には表示されなくなります。');
  });

  test('失敗したら日本語で理由を出し、切り替えは元の位置のまま', async () => {
    fetchMock.mockImplementationOnce(async () => {
      throw new Error('down');
    });
    view(false, false, false);
    fireEvent.click(toggle('参加者一覧'));
    fireEvent.click(screen.getByRole('button', { name: '公開する' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('ネットワークに繋がりません');
    expect(toggle('参加者一覧')).toHaveAttribute('aria-checked', 'false');
    expect(refresh).not.toHaveBeenCalled();
  });

  test('ログアウトすると / へ移る', async () => {
    view(false, false, false);
    fireEvent.click(screen.getByRole('button', { name: 'ログアウト' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/session', { method: 'DELETE' });
  });
});
