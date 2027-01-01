import { render, screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { StandingsTable } from '@/mock/ui/bracket/standings-table';
import type { StandingRow, Team } from '@/mock/ui/bracket/types';

const teams: Team[] = [
  { number: 1, name: '愛知南' },
  { number: 2, name: '愛知中央' },
  { number: 3, name: '愛知北' },
];

const rows: StandingRow[] = [
  { rank: 1, teamNumber: 1, stageWins: 2, matchWins: 14, totalPoints: 310, isSelf: false },
  { rank: 2, teamNumber: 3, stageWins: 1, matchWins: 9, totalPoints: 250, isSelf: false },
  { rank: 3, teamNumber: 2, stageWins: 0, matchWins: 3, totalPoints: 180, isSelf: true },
];

const view = (
  overrides: { rows?: StandingRow[] | null; adminOnly?: boolean; isFinal?: boolean } = {}
) =>
  render(
    <StandingsTable
      teams={teams}
      rows={overrides.rows === undefined ? rows : overrides.rows}
      stageName="団体戦"
      adminOnly={overrides.adminOnly}
      isFinal={overrides.isFinal ?? true}
    />
  );

const TIE_NOTE = '同順位は会場のじゃんけんで決めます';

describe('StandingsTable', () => {
  test('列は 順位 / チーム / 団体戦の勝ち / 試合の勝ち / 総得点（1 つ目の名前は段の名前から）', () => {
    view();

    expect(screen.getByRole('heading', { name: '順位表' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      '順位',
      'チーム',
      '団体戦の勝ち',
      '試合の勝ち',
      '総得点',
    ]);
  });

  test('各チームの行が、順位と 3 つの数つきで出る', () => {
    view();

    const cells = within(screen.getByTestId('standing-row-1')).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual(['1', '愛知南', '2', '14', '310']);
  });

  test('見出しは、試合が残っている間だけ「（暫定）」が付く', () => {
    const { unmount } = view({ isFinal: false });
    expect(screen.getByRole('heading', { name: '順位表（暫定）' })).toBeInTheDocument();
    unmount();

    view({ isFinal: true });
    expect(screen.getByRole('heading', { name: '順位表' })).toBeInTheDocument();
  });

  test('順位の決め方が段の名前で出る', () => {
    view();

    expect(
      screen.getByText('順位は 団体戦の勝ち → 試合の勝ち → 総得点 → 直接対決 の順で決定')
    ).toBeInTheDocument();
  });

  test('同順位があるときだけ「同順位は会場のじゃんけんで決めます」を添える', () => {
    const { unmount } = view();
    expect(screen.queryByText(TIE_NOTE)).not.toBeInTheDocument();
    unmount();

    view({ rows: [rows[0], { ...rows[1], rank: 1 }, rows[2]] });
    expect(screen.getByText(TIE_NOTE)).toBeInTheDocument();
  });

  test('数える試合が残っている間は、同順位でもじゃんけんの案内を出さない', () => {
    view({ rows: rows.map((row) => ({ ...row, rank: 1 })), isFinal: false });

    expect(screen.queryByText(TIE_NOTE)).not.toBeInTheDocument();
  });

  test('自分のチームの行だけ強調表示される', () => {
    view();

    // 色の名前や色コードは見ない（変えるたびに壊れるため）。
    // 「自分の行にだけ下地の色が付いている」ことだけを見る。
    const backgroundClasses = (row: HTMLElement) =>
      row.className.split(/\s+/).filter((name) => name.startsWith('bg-'));

    expect(backgroundClasses(screen.getByTestId('standing-row-2'))).toHaveLength(1);
    for (const row of rows.filter((row) => !row.isSelf)) {
      expect(backgroundClasses(screen.getByTestId(`standing-row-${row.teamNumber}`))).toEqual([]);
    }
  });

  test('公開前は、表の代わりに「順位は閉会式で発表します」と出る', () => {
    view({ rows: null });

    expect(screen.getByText('順位は閉会式で発表します')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  test('管理者が公開前に見るときは「参加者にはまだ見えません」と出る', () => {
    const { unmount } = view({ adminOnly: true });
    expect(screen.getByText('参加者にはまだ見えません')).toBeInTheDocument();
    unmount();

    view();
    expect(screen.queryByText('参加者にはまだ見えません')).not.toBeInTheDocument();
  });
});
