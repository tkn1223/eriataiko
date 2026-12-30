import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { ClosedScreen } from '@/ui/components/closed-screen';
import type { Screen } from '@/domain/release';

describe('公開前の画面', () => {
  test.each<[Screen, string, string]>([
    ['participants', '参加者一覧は公開前です', '準備ができしだい、ここに表示します。'],
    ['bracket', '対戦表は公開前です', 'チームの組み合わせは、準備ができしだいここに表示します。'],
    ['matches', '進行表は公開前です', '試合の順番とコートは、準備ができしだいここに表示します。'],
    ['courts', '試合速報は公開前です', '大会当日、試合の点数をここで見られます。'],
    ['me', 'myページは公開前です', '大会当日、自分の試合をここで確認できます。'],
  ])('%s の見出しと説明', (screenName, heading, message) => {
    render(<ClosedScreen screen={screenName} participantsReleased={false} />);

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  test('参加者一覧が公開中なら［参加者一覧を見る］を置く', () => {
    render(<ClosedScreen screen="courts" participantsReleased />);

    expect(screen.getByRole('link', { name: '参加者一覧を見る' })).toHaveAttribute(
      'href',
      '/participants'
    );
  });
});
