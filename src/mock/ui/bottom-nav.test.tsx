import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { AppHrefProvider } from '@/mock/ui/app-href';
import { BottomNav } from '@/mock/ui/bottom-nav';

const mockPathname = vi.hoisted(() => vi.fn(() => '/courts'));
vi.mock('next/navigation', () => ({ usePathname: mockPathname }));

describe('BottomNav', () => {
  test('4 つのメニューが並ぶ', () => {
    render(<BottomNav />);

    const labels = ['試合速報', '進行表', '対戦表', 'myページ'];
    for (const label of labels) {
      expect(screen.getByRole('link', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  test('「結果LIVE」の名前はメニューに残っていない（「試合速報」に変えた）', () => {
    render(<BottomNav />);

    expect(screen.queryByRole('link', { name: /結果LIVE/ })).not.toBeInTheDocument();
  });

  test('メニューと行き先が対応している', () => {
    render(<BottomNav />);

    expect(screen.getByRole('link', { name: /試合速報/ })).toHaveAttribute('href', '/courts');
    expect(screen.getByRole('link', { name: /進行表/ })).toHaveAttribute('href', '/matches');
    expect(screen.getByRole('link', { name: /対戦表/ })).toHaveAttribute('href', '/bracket');
    expect(screen.getByRole('link', { name: /myページ/ })).toHaveAttribute('href', '/me');
  });

  test('いま見ている画面のメニューだけ現在地として印が付く', () => {
    mockPathname.mockReturnValue('/bracket');
    render(<BottomNav />);

    expect(screen.getByRole('link', { name: /対戦表/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /試合速報/ })).not.toHaveAttribute('aria-current');
  });

  test('進行表の下の画面（/matches/[matchId]・/matches/[matchId]/correct）でも「進行表」が現在地', () => {
    for (const path of ['/matches/abc', '/matches/abc/correct']) {
      mockPathname.mockReturnValue(path);
      const { unmount } = render(<BottomNav />);

      expect(screen.getByRole('link', { name: /進行表/ })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: /試合速報/ })).not.toHaveAttribute('aria-current');
      unmount();
    }
  });

  test('黒地で、開いている項目だけ金色。どの項目にも印（SVG）が付く', () => {
    mockPathname.mockReturnValue('/courts');
    render(<BottomNav />);

    expect(screen.getByRole('navigation', { name: 'メインメニュー' })).toHaveClass('app-nav');
    expect(screen.getByRole('link', { name: /試合速報/ })).toHaveClass('app-nav-active');
    expect(screen.getByRole('link', { name: /進行表/ })).not.toHaveClass('app-nav-active');
    for (const link of screen.getAllByRole('link')) {
      expect(link.querySelector('svg')).not.toBeNull();
    }
  });

  test('参加者一覧（/participants）では「対戦表」が現在地。メニューは 4 つのまま', () => {
    mockPathname.mockReturnValue('/participants');
    render(<BottomNav />);

    expect(screen.getByRole('link', { name: /対戦表/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });

  test('渡された項目だけ出る。参加者 / 進行表 / 対戦表 の 3 つでは、参加者一覧は「参加者」が現在地', () => {
    mockPathname.mockReturnValue('/participants');
    render(<BottomNav items={['/participants', '/matches', '/bracket']} />);

    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
      '参加者',
      '進行表',
      '対戦表',
    ]);
    expect(screen.getByRole('link', { name: '参加者' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '対戦表' })).not.toHaveAttribute('aria-current');
  });

  test('項目が無ければ、メニューそのものを出さない', () => {
    render(<BottomNav items={[]} />);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

describe('BottomNav（mock の画面）', () => {
  const renderMock = () =>
    render(
      <AppHrefProvider prefix="/mock">
        <BottomNav />
      </AppHrefProvider>
    );

  test('行き先が /mock/ の中になり、現在地も分かる', () => {
    mockPathname.mockReturnValue('/mock/matches/abc');
    renderMock();

    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/mock/courts',
      '/mock/matches',
      '/mock/bracket',
      '/mock/me',
    ]);
    expect(screen.getByRole('link', { name: /進行表/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /試合速報/ })).not.toHaveAttribute('aria-current');
  });
});
