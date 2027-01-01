import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { LeagueMatrix } from '@/mock/ui/bracket/league-matrix';
import type { LeagueCard, Team } from '@/mock/ui/bracket/types';

const teams: Team[] = [
  { number: 1, name: '愛知南' },
  { number: 2, name: '愛知中央' },
  { number: 3, name: '愛知北' },
  { number: 4, name: '愛知西' },
];

function card(overrides: Partial<LeagueCard> & Pick<LeagueCard, 'id' | 'teamA' | 'teamB'>) {
  return {
    stageId: 'stage-league',
    status: 'waiting',
    matches: [],
    ...overrides,
  } satisfies LeagueCard;
}

const cards: LeagueCard[] = [
  card({ id: 'c-1-2', teamA: 1, teamB: 2, status: 'done', gamesWonA: 2, gamesWonB: 1 }),
  card({ id: 'c-2-3', teamA: 2, teamB: 3, status: 'live', gamesWonA: 1, gamesWonB: 0 }),
  card({ id: 'c-1-4', teamA: 1, teamB: 4 }),
  card({ id: 'c-3-4', teamA: 3, teamB: 4, status: 'done', gamesWonA: 1, gamesWonB: 1 }),
];

function renderMatrix(
  overrides: {
    cards?: LeagueCard[];
    onSelectCard?: (card: LeagueCard) => void;
    selfTeamNumber?: number;
    selfTeamName?: string;
    resultsHidden?: boolean;
  } = {}
) {
  return render(
    <LeagueMatrix
      stageName="予選リーグ"
      teams={teams}
      cards={overrides.cards ?? cards}
      selfTeamNumber={overrides.selfTeamNumber}
      selfTeamName={overrides.selfTeamName}
      resultsHidden={overrides.resultsHidden}
      onSelectCard={overrides.onSelectCard ?? (() => {})}
    />
  );
}

describe('LeagueMatrix', () => {
  test('4×4 の星取表が出る。自分同士のマスは空', () => {
    renderMatrix();

    // 4 チーム × 4 チーム - 対角線(自分同士) 4 マス = 12 マス。
    // 対戦がある 4 つ（両側から見るので 8 マス）だけが押せて、残り 4 マスは「－」
    expect(screen.getAllByRole('button')).toHaveLength(8);
    expect(screen.getAllByText('－')).toHaveLength(4);
    for (const team of teams) {
      expect(
        screen.queryByRole('button', { name: `${team.name} 対 ${team.name} の対戦` })
      ).not.toBeInTheDocument();
    }
  });

  test('マスに ○ / ● /「試合中」/「未」が状態どおりに出る', () => {
    renderMatrix();

    // 愛知南が 2-1 で勝ち、愛知中央は負け
    expect(screen.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' })).toHaveTextContent(
      '○'
    );
    expect(screen.getByRole('button', { name: '愛知中央 対 愛知南 の対戦' })).toHaveTextContent(
      '●'
    );
    expect(screen.getByRole('button', { name: '愛知中央 対 愛知北 の対戦' })).toHaveTextContent(
      '試合中'
    );
    expect(screen.getByRole('button', { name: '愛知南 対 愛知西 の対戦' })).toHaveTextContent('未');
  });

  test('終わった対戦の勝ち試合数が同じマスは、○ でも ● でもなく △（引き分け）になる', () => {
    renderMatrix();

    for (const name of ['愛知北 対 愛知西 の対戦', '愛知西 対 愛知北 の対戦']) {
      const cell = screen.getByRole('button', { name });
      expect(cell).toHaveTextContent('△');
      expect(cell).not.toHaveTextContent('○');
      expect(cell).not.toHaveTextContent('●');
      expect(cell).toHaveTextContent('1-1');
    }
    // 読み上げでも意味が伝わる
    expect(screen.getAllByRole('img', { name: '引き分け' })).toHaveLength(2);
  });

  test('終了・進行中のマスにはスコア（例 2-1）が出て、未実施のマスには出ない', () => {
    renderMatrix();

    expect(screen.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' })).toHaveTextContent(
      '2-1'
    );
    // 行チームから見た数字になる（愛知中央側は 1-2）
    expect(screen.getByRole('button', { name: '愛知中央 対 愛知南 の対戦' })).toHaveTextContent(
      '1-2'
    );
    expect(screen.getByRole('button', { name: '愛知中央 対 愛知北 の対戦' })).toHaveTextContent(
      '1-0'
    );

    const waitingCell = screen.getByRole('button', { name: '愛知南 対 愛知西 の対戦' });
    expect(waitingCell).not.toHaveTextContent(/\d+-\d+/);
  });

  test('星取表のカードに「対戦中」「対戦終了」の数の文字は出ない', () => {
    renderMatrix();

    expect(screen.getByRole('heading', { name: '予選リーグの表' })).toBeInTheDocument();
    expect(screen.queryByText(/対戦中|対戦終了/)).not.toBeInTheDocument();
  });

  test('チームに入っている人には、右上に「自分：<チーム名>」の札が出る。観戦者には出ない', () => {
    const { unmount } = renderMatrix({ selfTeamNumber: 2, selfTeamName: teams[1].name });
    expect(screen.getByText(`自分：${teams[1].name}`)).toBeInTheDocument();
    unmount();

    renderMatrix();
    expect(screen.queryByText(/自分：/)).not.toBeInTheDocument();
  });

  test('見出しの下に説明の 1 行が出る', () => {
    renderMatrix();

    expect(
      screen.getByText('左のチームから見た結果です。マスを押すと中身が見られます。')
    ).toBeInTheDocument();
  });

  test('表の下に凡例「○ 勝ち ● 負け △ 引き分け 未 未実施」と「数字は、対戦内の勝ち試合数です。」が出る', () => {
    renderMatrix();

    expect(screen.getByText('○ 勝ち ● 負け △ 引き分け 未 未実施')).toBeInTheDocument();
    expect(screen.getByText('数字は、対戦内の勝ち試合数です。')).toBeInTheDocument();
  });

  test('自分のチームの行の見出しにだけ「自分」が出る', () => {
    renderMatrix({ selfTeamNumber: 1 });

    expect(screen.getAllByText('自分')).toHaveLength(1);
    const selfRow = screen.getByRole('rowheader', { name: /愛知南/ });
    expect(selfRow).toHaveTextContent('自分');
    expect(screen.getByRole('rowheader', { name: /愛知中央/ })).not.toHaveTextContent('自分');
  });

  test('自分のチームが無い（観戦者・チームなし）ときは「自分」がどこにも出ない', () => {
    renderMatrix();

    expect(screen.queryByText('自分')).not.toBeInTheDocument();
  });

  test('読み上げ用の言葉（勝ち / 負け）が、○ と ● に付いている', () => {
    renderMatrix();

    expect(screen.getAllByRole('img', { name: '勝ち' })).toHaveLength(1);
    expect(screen.getAllByRole('img', { name: '負け' })).toHaveLength(1);
  });

  test('マスを押すと、そのカードを渡して onSelectCard が呼ばれる', () => {
    const onSelectCard = vi.fn();
    renderMatrix({ onSelectCard });

    fireEvent.click(screen.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' }));

    expect(onSelectCard).toHaveBeenCalledWith(expect.objectContaining({ teamA: 1, teamB: 2 }));
  });

  test('対戦が無い組み合わせは「－」が出る', () => {
    renderMatrix({ cards: cards.filter((c) => c.id !== 'c-1-4') });

    expect(
      screen.queryByRole('button', { name: '愛知南 対 愛知西 の対戦' })
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('－').length).toBeGreaterThan(0);
  });
});

/** 仕様: docs/specs/2026-12-30-fifth-rules.md（PR 2） */
describe('LeagueMatrix（順位の公開前）', () => {
  // 公開前の対戦には、勝ち数そのものが入っていない
  const hiddenCards = cards.map(({ gamesWonA, gamesWonB, ...rest }) => {
    void gamesWonA;
    void gamesWonB;
    return rest;
  });
  const cellOf = (row: string, column: string) =>
    screen.getByRole('button', { name: `${row} 対 ${column} の対戦` });

  test('マスには「未 / 試合中 / 終了」だけが出る', () => {
    renderMatrix({ cards: hiddenCards, resultsHidden: true });

    expect(cellOf('愛知南', '愛知中央')).toHaveTextContent(/^終了$/);
    expect(cellOf('愛知中央', '愛知南')).toHaveTextContent(/^終了$/);
    expect(cellOf('愛知中央', '愛知北')).toHaveTextContent(/^試合中$/);
    expect(cellOf('愛知南', '愛知西')).toHaveTextContent(/^未$/);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  test('勝ち負けが分かる色を使わない（終わったマスはどれも同じ見た目）', () => {
    renderMatrix({ cards: hiddenCards, resultsHidden: true });

    expect(cellOf('愛知南', '愛知中央').className).toBe(cellOf('愛知中央', '愛知南').className);
    expect(cellOf('愛知南', '愛知中央').className).not.toContain('gold');
  });

  test('凡例を出さない', () => {
    renderMatrix({ cards: hiddenCards, resultsHidden: true });

    expect(screen.queryByText(/○ 勝ち/)).not.toBeInTheDocument();
    expect(screen.queryByText(/勝ち試合数/)).not.toBeInTheDocument();
    expect(screen.getByText('マスを押すと中身が見られます。')).toBeInTheDocument();
  });
});
