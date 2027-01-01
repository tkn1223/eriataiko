import { render, screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { teamBgClass } from '@/domain/class-labels';
import { KoBracket } from '@/mock/ui/bracket/ko-bracket';
import type { KoBracketData, KoMatch, KoSlot } from '@/mock/ui/bracket/types';

const empty = (label: string): KoSlot => ({ label, isDecided: false });
const team = (label: string, teamNumber: number): KoSlot => ({
  label,
  isDecided: true,
  teamNumber,
});

function koMatch(id: string, overrides: Partial<KoMatch> = {}): KoMatch {
  return {
    id,
    slotA: empty('空枠A'),
    slotB: empty('空枠B'),
    status: 'waiting',
    ...overrides,
  };
}

/** 予選リーグ中の形: どの枠も空枠の名前だけ。 */
const beforeLeagueEnds: KoBracketData = {
  leagueFinished: false,
  leagueName: '団体戦',
  semifinals: [
    koMatch('semi-1', { slotA: empty('予選1位'), slotB: empty('予選4位') }),
    koMatch('semi-2', { slotA: empty('予選2位'), slotB: empty('予選3位') }),
  ],
  final: koMatch('final', { slotA: empty('準決勝1 勝者'), slotB: empty('準決勝2 勝者') }),
  thirdPlace: koMatch('third', { slotA: empty('準決勝1 敗者'), slotB: empty('準決勝2 敗者') }),
  champion: { decided: false },
};

describe('KoBracket', () => {
  test('見出しは「決勝」「3位決定戦」の 2 つだけで、「準決勝」の見出しは無い', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    const headings = screen.getAllByRole('heading').map((heading) => heading.textContent);
    expect(headings).toEqual(['決勝', '3位決定戦']);
    for (const heading of screen.getAllByRole('heading')) {
      expect(heading).toHaveClass('font-mincho');
    }
  });

  test('上から 決勝の見出し → 決勝の箱 → 準決勝①② → 3位決定戦の見出し → 3位決定戦の箱 の順に並ぶ', () => {
    const { container } = render(<KoBracket data={beforeLeagueEnds} />);

    const html = container.innerHTML;
    const at = (element: Element) => html.indexOf(element.outerHTML);
    const [finalHeading, thirdHeading] = screen.getAllByRole('heading');
    const order = [
      finalHeading,
      screen.getByTestId('ko-match-final'),
      screen.getByTestId('ko-match-semi-1'),
      screen.getByTestId('ko-match-semi-2'),
      thirdHeading,
      screen.getByTestId('ko-match-third'),
    ].map(at);
    expect(order).toEqual([...order].sort((x, y) => x - y));
    expect(new Set(order).size).toBe(order.length);
    expect(container.querySelector('.overflow-x-auto')).toBeNull();
  });

  test('優勝の札は決勝の箱の中にある', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(within(finalBox).getByTestId('ko-champion-box')).toBeInTheDocument();
  });

  test('3位決定戦の箱には優勝の札が無く、準決勝①②の箱の上に名前と状態「試合前」が出る', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    expect(
      within(screen.getByTestId('ko-match-third')).queryByTestId('ko-champion-box')
    ).not.toBeInTheDocument();
    const first = screen.getByTestId('ko-match-semi-1');
    expect(within(first).getByText('準決勝①')).toBeInTheDocument();
    expect(within(first).getByText('試合前')).toBeInTheDocument();
    expect(within(screen.getByTestId('ko-match-semi-2')).getByText('準決勝②')).toBeInTheDocument();
    expect(screen.queryByText('まだ')).not.toBeInTheDocument();
  });

  test('3位決定戦の箱も、試合中なら「試合中」の札が出る', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      thirdPlace: koMatch('third', {
        slotA: team('愛知南', 1),
        slotB: team('愛知北', 3),
        status: 'live',
        scoreA: 0,
        scoreB: 1,
      }),
    };
    render(<KoBracket data={data} />);

    expect(within(screen.getByTestId('ko-match-third')).getByText('試合中')).toBeInTheDocument();
  });

  test('準決勝の箱は、試合中なら緑の枠で、行の高さが 46px 以上、点数は 22px', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      semifinals: [
        koMatch('semi-1', {
          slotA: team('愛知南', 1),
          slotB: team('愛知西', 4),
          status: 'live',
          scoreA: 1,
          scoreB: 0,
        }),
        beforeLeagueEnds.semifinals[1],
      ],
    };
    render(<KoBracket data={data} />);

    const box = screen.getByTestId('ko-match-semi-1');
    expect(box).toHaveClass('border-status-live-dot');
    expect(within(box).getByText('愛知南').parentElement).toHaveClass('min-h-[46px]');
    expect(within(box).getByTestId('ko-score-a')).toHaveClass('text-[22px]');
    expect(within(box).getByText('愛知南')).toHaveClass('text-[15px]');
  });

  test('終わった準決勝の箱には「終了」が出る', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      semifinals: [
        koMatch('semi-1', {
          slotA: team('愛知南', 1),
          slotB: team('愛知西', 4),
          status: 'done',
          scoreA: 2,
          scoreB: 1,
        }),
        beforeLeagueEnds.semifinals[1],
      ],
    };
    render(<KoBracket data={data} />);

    expect(within(screen.getByTestId('ko-match-semi-1')).getByText('終了')).toBeInTheDocument();
  });

  test('決勝・3位決定戦は、点数が無ければ真ん中に「VS」が出て、空の枠は名前の札で出る', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    for (const id of ['final', 'third']) {
      const box = screen.getByTestId(`ko-match-${id}`);
      expect(within(box).getByText('VS')).toBeInTheDocument();
      expect(within(box).queryByTestId('ko-score-a')).not.toBeInTheDocument();
    }
    expect(screen.getByText('準決勝1 勝者')).toHaveClass('bg-fill-row');
  });

  test('決勝・3位決定戦の点数「A-B」は折り返さない', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      final: koMatch('final', {
        slotA: team('愛知南', 1),
        slotB: team('愛知北', 3),
        status: 'done',
        scoreA: 2,
        scoreB: 1,
      }),
    };
    render(<KoBracket data={data} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(within(finalBox).getByTestId('ko-score-a').parentElement).toHaveClass(
      'whitespace-nowrap'
    );
    expect(finalBox).toHaveTextContent('2-1');
  });

  test('決勝・3位決定戦の自分のチームの下に「自分のチーム」が出る。自分が出ていなければ出ない', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      final: koMatch('final', { slotA: team('愛知南', 1), slotB: team('愛知北', 3) }),
      thirdPlace: koMatch('third', { slotA: team('愛知西', 4), slotB: team('愛知東', 2) }),
    };
    const { unmount } = render(<KoBracket data={data} selfTeamNumber={1} />);
    expect(within(screen.getByTestId('ko-match-final')).getAllByText('自分のチーム')).toHaveLength(
      1
    );
    unmount();

    const third = render(<KoBracket data={data} selfTeamNumber={2} />);
    expect(within(screen.getByTestId('ko-match-third')).getAllByText('自分のチーム')).toHaveLength(
      1
    );
    third.unmount();

    render(<KoBracket data={data} />);
    expect(screen.queryByText('自分のチーム')).not.toBeInTheDocument();
  });

  test('優勝が決まっていなければ、決勝の箱の札に「優勝 未確定」が出る', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    expect(screen.getByTestId('ko-champion-box')).toHaveTextContent('優勝 未確定');
    expect(screen.queryByText('まだ決まっていません')).not.toBeInTheDocument();
  });

  test('優勝が決まっていれば、札に「🏆 優勝 チーム名」が出て、黒い帯も「まだ」も出ない', () => {
    render(
      <KoBracket data={{ ...beforeLeagueEnds, champion: { decided: true, teamName: '愛知南' } }} />
    );

    const box = screen.getByTestId('ko-champion-box');
    expect(box).toHaveTextContent('🏆 優勝 愛知南');
    expect(box).toHaveClass('bg-ink');
    expect(screen.queryByText('🏆 優勝：愛知南')).not.toBeInTheDocument();
    expect(screen.queryByText('まだ決まっていません')).not.toBeInTheDocument();
    expect(screen.getAllByText(/優勝/)).toHaveLength(1);
  });

  test('決まっていない枠は、表に入っている空枠の名前がそのまま出る', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    for (const label of [
      '予選1位',
      '予選2位',
      '予選3位',
      '予選4位',
      '準決勝1 勝者',
      '準決勝2 勝者',
      '準決勝1 敗者',
      '準決勝2 敗者',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  test('チームが入っている枠はチーム名とチーム色の四角で出て、空の枠には四角が付かない', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      semifinals: [
        koMatch('semi-1', { slotA: team('愛知南', 1), slotB: empty('予選4位') }),
        beforeLeagueEnds.semifinals[1],
      ],
    };
    render(<KoBracket data={data} />);

    const box = screen.getByTestId('ko-match-semi-1');
    expect(within(box).getByText('愛知南')).toBeInTheDocument();
    const dots = box.querySelectorAll('[data-testid="ko-team-dot"]');
    expect(dots).toHaveLength(1);
    expect(dots[0].className).toContain(teamBgClass(1));
    expect(within(box).getByText('予選4位')).toBeInTheDocument();
  });

  test('総当たりの段が終わるまでは「組み合わせは団体戦終了後に確定します」と出す', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    expect(screen.getByText('組み合わせは団体戦終了後に確定します')).toBeInTheDocument();
  });

  test('予選リーグが終わっていれば、その注記は出ない', () => {
    render(<KoBracket data={{ ...beforeLeagueEnds, leagueFinished: true }} />);

    expect(screen.queryByText('組み合わせは団体戦終了後に確定します')).not.toBeInTheDocument();
  });

  test('進行中の対戦には「試合中」の札が出て、その数字（勝ち試合数）が出る', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      final: koMatch('final', {
        slotA: team('愛知南', 1),
        slotB: team('愛知北', 3),
        status: 'live',
        scoreA: 1,
        scoreB: 0,
      }),
    };
    render(<KoBracket data={data} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(within(finalBox).getByText('試合中')).toBeInTheDocument();
    expect(finalBox).toHaveAttribute('data-status', 'live');
    expect(within(finalBox).getByTestId('ko-score-a')).toHaveTextContent('1');
    expect(within(finalBox).getByTestId('ko-score-b')).toHaveTextContent('0');
  });

  test('終わった対戦は数字が出て、勝った側の名前が太字になる', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      final: koMatch('final', {
        slotA: team('愛知南', 1),
        slotB: team('愛知北', 3),
        status: 'done',
        scoreA: 0,
        scoreB: 2,
      }),
    };
    render(<KoBracket data={data} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(finalBox).toHaveAttribute('data-status', 'done');
    expect(within(finalBox).getByTestId('ko-score-a')).toHaveTextContent('0');
    expect(within(finalBox).getByTestId('ko-score-b')).toHaveTextContent('2');
    expect(within(finalBox).getByText('愛知北').className).toContain('font-black');
    expect(within(finalBox).getByText('愛知南').className).not.toContain('font-black');
  });

  test('終わった準決勝は、勝った側の行が金色の地で、負けた側は名前も数字も薄い字になる', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      semifinals: [
        koMatch('semi-1', {
          slotA: team('愛知南', 1),
          slotB: team('愛知西', 4),
          status: 'done',
          scoreA: 1,
          scoreB: 2,
        }),
        beforeLeagueEnds.semifinals[1],
      ],
    };
    render(<KoBracket data={data} />);

    const box = screen.getByTestId('ko-match-semi-1');
    const winnerName = within(box).getByText('愛知西');
    const loserName = within(box).getByText('愛知南');
    expect(winnerName.closest('.bg-gold-soft')).not.toBeNull();
    expect(loserName.closest('.bg-gold-soft')).toBeNull();
    expect(loserName).toHaveClass('text-gray-500');
    expect(winnerName).not.toHaveClass('text-gray-500');
    expect(within(box).getByTestId('ko-score-a')).toHaveClass('text-gray-500');
    expect(within(box).getByTestId('ko-score-b')).not.toHaveClass('text-gray-500');
  });

  test('終わった決勝は、負けた側の名前が薄い字になり、勝った側はチームの色のまま', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      final: koMatch('final', {
        slotA: team('愛知南', 1),
        slotB: team('愛知北', 3),
        status: 'done',
        scoreA: 0,
        scoreB: 2,
      }),
    };
    render(<KoBracket data={data} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(within(finalBox).getByText('愛知南')).toHaveClass('text-gray-500');
    expect(within(finalBox).getByText('愛知北')).not.toHaveClass('text-gray-500');
  });

  test('終わった対戦が引き分けなら、どちらの名前も太字にしない', () => {
    const data: KoBracketData = {
      ...beforeLeagueEnds,
      final: koMatch('final', {
        slotA: team('愛知南', 1),
        slotB: team('愛知北', 3),
        status: 'done',
        scoreA: 1,
        scoreB: 1,
      }),
    };
    render(<KoBracket data={data} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(within(finalBox).getByText('愛知南').className).not.toContain('font-black');
    expect(within(finalBox).getByText('愛知北').className).not.toContain('font-black');
  });

  test('まだ始まっていない対戦には「試合中」の札も数字も出ない', () => {
    render(<KoBracket data={beforeLeagueEnds} />);

    const finalBox = screen.getByTestId('ko-match-final');
    expect(finalBox).toHaveAttribute('data-status', 'waiting');
    expect(within(finalBox).queryByText('試合中')).not.toBeInTheDocument();
    expect(within(finalBox).queryByTestId('ko-score-a')).not.toBeInTheDocument();
  });
});
