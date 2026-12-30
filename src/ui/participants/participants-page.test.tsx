import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import { NavbarSubtitleSetterContext } from '@/ui/navbar-subtitle';
import { ParticipantsPage } from '@/ui/participants/participants-page';
import { buildParticipantsView } from '@/usecases/build-participants-view';

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1） */
const person = (name: string, n: number, teamId: string | null, divisionId: string | null) => ({
  id: name,
  name,
  playerNumber: n,
  teamId,
  divisionId,
});

const view = buildParticipantsView({
  teams: [
    { id: 't1', teamNumber: 1, name: 'あおぞら', sortOrder: 10 },
    { id: 't2', teamNumber: 2, name: 'もみじ', sortOrder: 20 },
  ],
  divisions: [
    { id: 'd1', name: '1部', sortOrder: 10 },
    { id: 'd2', name: '2部', sortOrder: 20 },
  ],
  participants: [
    person('ハルキ', 101, 't1', 'd1'),
    person('ミドリ', 102, 't1', 'd1'),
    person('ソウタ', 103, 't1', 'd2'),
    person('はるか', 104, 't2', 'd2'),
    person('ケイ', 105, 't2', 'd2'),
    person('係の人', 106, null, null),
  ],
});

const search = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox', { name: '選手名で探す' }), {
    target: { value },
  });
const button = (group: string, name: string) =>
  within(screen.getByRole('group', { name: group })).getByRole('button', { name });
const names = () => screen.queryAllByTestId('participant').map((item) => item.textContent);
const marked = () => [...document.querySelectorAll('mark')].map((mark) => mark.textContent);

describe('ParticipantsPage', () => {
  test('チーム → 部の順で名前が出る。選手番号は出ない', () => {
    const { container } = render(<ParticipantsPage view={view} />);

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'あおぞら',
      'もみじ',
    ]);
    expect(names()).toEqual(['ハルキ', 'ミドリ', 'ソウタ', 'はるか', 'ケイ']);
    expect(container.textContent).not.toMatch(/10[1-6]/);
    expect(screen.queryByText('係の人')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'すべて表示' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  test('チームのカードに人数が出る', () => {
    render(<ParticipantsPage view={view} />);

    expect(screen.getAllByTestId('participant-group-count').map((c) => c.textContent)).toEqual([
      '3名',
      '2名',
    ]);
  });

  test('「‹ 対戦表」で戻れる', () => {
    render(<ParticipantsPage view={view} />);

    expect(screen.getByRole('link', { name: '対戦表' })).toHaveAttribute('href', '/bracket');
  });

  test('副題は「参加者一覧 · ◯名」。絞り込んでも全員の人数のまま', () => {
    let subtitle: ReactNode = null;
    const setSubtitle = (content: ReactNode) => {
      if (content) subtitle = content;
    };
    render(
      <NavbarSubtitleSetterContext.Provider value={setSubtitle}>
        <ParticipantsPage view={view} />
      </NavbarSubtitleSetterContext.Provider>
    );
    search('はる');

    const { container } = render(<>{subtitle}</>);
    expect(container.textContent).toBe('参加者一覧 · 5名');
  });

  test('「はる」と打つと「ハルキ」も出る。当たった人は目立ち、同じチーム・同じ部の人は薄く残る', () => {
    render(<ParticipantsPage view={view} />);
    search('はる');

    expect(marked()).toEqual(['ハルキ', 'はるか']);
    expect(names()).toEqual(['ハルキ', 'ミドリ', 'はるか', 'ケイ']);
    expect(screen.getByRole('status')).toHaveTextContent('2名 見つかりました');
    expect(screen.getAllByTestId('participant-group-count').map((c) => c.textContent)).toEqual([
      '1名',
      '1名',
    ]);
  });

  test('空白だけの入力は「使っていない」扱い', () => {
    render(<ParticipantsPage view={view} />);
    search('  　');

    expect(names()).toHaveLength(5);
    expect(marked()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'すべて表示' })).not.toBeInTheDocument();
  });

  test('チームと部は 1 つだけ選べて、もう一度押すと外れる', () => {
    render(<ParticipantsPage view={view} />);
    const ao = button('チームで絞り込む', 'あおぞら');
    const momiji = button('チームで絞り込む', 'もみじ');

    fireEvent.click(ao);
    expect(ao).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(momiji);
    expect(ao).toHaveAttribute('aria-pressed', 'false');
    expect(names()).toEqual(['はるか', 'ケイ']);
    fireEvent.click(momiji);
    expect(momiji).toHaveAttribute('aria-pressed', 'false');
    expect(names()).toHaveLength(5);
  });

  test('名前・チーム・部を重ねて絞り込め、［すべて表示］で全員に戻る', () => {
    render(<ParticipantsPage view={view} />);

    fireEvent.click(button('部で絞り込む', '2部'));
    expect(screen.getByRole('status')).toHaveTextContent('3名');
    expect(screen.getByRole('status')).not.toHaveTextContent('見つかりました');
    fireEvent.click(button('チームで絞り込む', 'もみじ'));
    search('けい');
    expect(marked()).toEqual(['ケイ']);
    expect(names()).toEqual(['はるか', 'ケイ']);
    expect(screen.getByRole('status')).toHaveTextContent('1名 見つかりました');

    fireEvent.click(screen.getByRole('button', { name: 'すべて表示' }));
    expect(names()).toHaveLength(5);
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(button('部で絞り込む', '2部')).toHaveAttribute('aria-pressed', 'false');
    expect(button('チームで絞り込む', 'もみじ')).toHaveAttribute('aria-pressed', 'false');
  });

  test('当てはまる人がいないとき、その文が出る', () => {
    render(<ParticipantsPage view={view} />);
    search('ぜんぜん違う');

    expect(screen.getByRole('status')).toHaveTextContent('当てはまる人は見つかりませんでした');
    expect(names()).toEqual([]);
    expect(screen.getByRole('button', { name: 'すべて表示' })).toBeInTheDocument();
  });

  test('チーム分けの無い大会では、チームの段もチームの見出しも出ない', () => {
    render(
      <ParticipantsPage
        view={buildParticipantsView({
          teams: [],
          divisions: [{ id: 'd1', name: '1部', sortOrder: 10 }],
          participants: [person('ひろ', 1, null, 'd1')],
        })}
      />
    );

    expect(screen.queryByRole('group', { name: 'チームで絞り込む' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(names()).toEqual(['ひろ']);
  });

  test('1 人もいなければ「参加者はまだ登録されていません」（検索欄は出さない）', () => {
    render(
      <ParticipantsPage
        view={buildParticipantsView({ teams: [], divisions: [], participants: [] })}
      />
    );

    expect(screen.getByText('参加者はまだ登録されていません')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '対戦表' })).toBeInTheDocument();
  });

  test('戻る先が無い時期は「‹ 対戦表」を出さない', () => {
    render(<ParticipantsPage view={view} showBackToBracket={false} />);

    expect(screen.queryByRole('link', { name: '対戦表' })).not.toBeInTheDocument();
  });
});
