import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { NavbarSubtitleSetterContext } from '@/mock/ui/navbar-subtitle';
import { BracketPage } from '@/mock/ui/bracket/bracket-page';
import type {
  BracketStage,
  KoBracketData,
  KoBracketView,
  LeagueCard,
  StandingRow,
  Team,
} from '@/mock/ui/bracket/types';

const teams: Team[] = [
  { number: 1, name: '愛知南' },
  { number: 2, name: '愛知中央' },
];

const leagueCards: LeagueCard[] = [
  {
    id: 'card-1-2',
    stageId: 'stage-league',
    teamA: 1,
    teamB: 2,
    status: 'done',
    gamesWonA: 2,
    gamesWonB: 1,
    matches: [
      {
        id: 'm-1',
        classLabel: { name: '1部', colorNumber: 1 },
        status: 'done',
        teamAPlayers: ['佐藤', '鈴木'],
        teamBPlayers: ['山田', '田中'],
        gamesWonA: 1,
        gamesWonB: 0,
      },
    ],
  },
];

const LEAGUE: BracketStage = {
  id: 'stage-league',
  name: '予選リーグ',
  format: 'league',
  finishedCount: 1,
  totalCount: 1,
};
const KNOCKOUT: BracketStage = {
  id: 'stage-ko',
  name: '決勝トーナメント',
  format: 'knockout',
  finishedCount: 0,
  totalCount: 4,
};

const standings: StandingRow[] = [
  { rank: 1, teamNumber: 1, stageWins: 1, matchWins: 2, totalPoints: 60, isSelf: false },
  { rank: 2, teamNumber: 2, stageWins: 0, matchWins: 1, totalPoints: 50, isSelf: true },
];

const waitingSlot = (label: string) => ({ label, isDecided: false });
const koData: KoBracketData = {
  leagueName: '予選リーグ',
  leagueFinished: false,
  semifinals: [
    {
      id: 'semi-1',
      slotA: waitingSlot('予選1位'),
      slotB: waitingSlot('予選4位'),
      status: 'waiting',
    },
    {
      id: 'semi-2',
      slotA: waitingSlot('予選2位'),
      slotB: waitingSlot('予選3位'),
      status: 'waiting',
    },
  ],
  final: {
    id: 'final',
    slotA: waitingSlot('準決勝1 勝者'),
    slotB: waitingSlot('準決勝2 勝者'),
    status: 'waiting',
  },
  thirdPlace: {
    id: 'third',
    slotA: waitingSlot('準決勝1 敗者'),
    slotB: waitingSlot('準決勝2 敗者'),
    status: 'waiting',
  },
  champion: { decided: false },
};

function renderPage(
  overrides: {
    truncated?: boolean;
    koBracket?: KoBracketView;
    cards?: LeagueCard[];
    stages?: BracketStage[];
    currentStageId?: string;
    standings?: StandingRow[] | null;
    standingsAdminOnly?: boolean;
    standingsFinal?: boolean;
  } = {}
) {
  // 上の帯は外枠が持っているので、差し込まれた中身を受け取って、あとで描いて確かめる
  const setSubtitle = vi.fn<(content: ReactNode) => void>();
  const view = render(
    <NavbarSubtitleSetterContext.Provider value={setSubtitle}>
      <BracketPage
        teams={teams}
        leagueCards={overrides.cards ?? leagueCards}
        stages={overrides.stages ?? [LEAGUE, KNOCKOUT]}
        currentStageId={overrides.currentStageId ?? LEAGUE.id}
        standings={overrides.standings === undefined ? standings : overrides.standings}
        standingsStageName="予選リーグ"
        standingsAdminOnly={overrides.standingsAdminOnly}
        standingsFinal={overrides.standingsFinal ?? false}
        selfTeamNumber={2}
        koBracket={overrides.koBracket ?? { kind: 'ready', data: koData }}
        truncated={overrides.truncated ?? false}
        participantCount={72}
      />
    </NavbarSubtitleSetterContext.Provider>
  );
  /** 帯に最後に差し込まれた中身の文字。 */
  const subtitleText = () => {
    const content = setSubtitle.mock.calls.findLast(([value]) => value !== null)?.[0];
    return render(<>{content}</>).container.textContent;
  };
  return { ...view, subtitleText };
}

describe('BracketPage', () => {
  test('帯の小見出しが、選んだタブの段の名前と対戦数になる', () => {
    const { subtitleText } = renderPage({
      stages: [{ ...LEAGUE, finishedCount: 1, totalCount: 3 }, KNOCKOUT],
    });
    expect(subtitleText()).toBe('対戦表 ・ 予選リーグ 1/3 対戦終了');

    fireEvent.click(screen.getByRole('button', { name: '決勝トーナメント' }));
    expect(subtitleText()).toBe('対戦表 ・ 決勝トーナメント 0/4 対戦終了');
  });

  test('選んだ段の対戦が 0 件のときは、小見出しは「対戦表」だけ', () => {
    const { subtitleText } = renderPage({
      cards: [],
      stages: [{ ...LEAGUE, finishedCount: 0, totalCount: 0 }],
    });

    expect(subtitleText()).toBe('対戦表');
  });

  test('本文に大きな「対戦表」の見出しは無い', () => {
    renderPage();

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByText('対戦表')).not.toBeInTheDocument();
  });

  test('本文の余白は進行表と同じ（横 px-3、上 pt-3）', () => {
    const { container } = renderPage();

    expect(container.firstElementChild).toHaveClass('px-3', 'pt-3');
  });

  test('チームに入っている人には、星取表カードの右上に「自分：愛知中央」の札が出る', () => {
    renderPage();

    const card = screen.getByRole('heading', { name: '予選リーグの表' }).closest('section');
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText('自分：愛知中央')).toBeInTheDocument();
  });

  test('観戦者（自分のチームが無い）には、その札が出ない', () => {
    render(
      <BracketPage
        teams={teams}
        leagueCards={leagueCards}
        stages={[LEAGUE, KNOCKOUT]}
        currentStageId={LEAGUE.id}
        standings={standings.map((row) => ({ ...row, isSelf: false }))}
        standingsStageName="予選リーグ"
        standingsFinal={false}
        koBracket={{ kind: 'ready', data: koData }}
        truncated={false}
        participantCount={72}
      />
    );

    expect(screen.queryByText(/自分：/)).not.toBeInTheDocument();
  });

  test('「予選リーグの表に戻る」でも、詳細が閉じる', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' }));

    fireEvent.click(screen.getByRole('button', { name: '予選リーグの表に戻る' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('「予選リーグ」「決勝トーナメント」の切り替えが出て、押すと中身が入れ替わる', () => {
    renderPage();

    // 初期状態は予選リーグ側
    expect(screen.queryByText('3位決定戦')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '決勝トーナメント' }));

    expect(screen.queryByRole('heading', { name: '予選リーグの表' })).not.toBeInTheDocument();
    expect(screen.getByText('3位決定戦')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '予選リーグ' }));
    expect(screen.getByRole('heading', { name: '予選リーグの表' })).toBeInTheDocument();
  });

  test('マスを押すと詳細が下から出て、その対戦の試合一覧が並ぶ。「閉じる」で閉じる', () => {
    renderPage();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '予選リーグ・対戦詳細' })).toBeInTheDocument();
    expect(screen.getByText('○ 愛知南の勝利')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /閉じる/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('読む上限を超えていたら、出しきれていないかもしれないと知らせる', () => {
    renderPage({ truncated: true });

    expect(screen.getByRole('alert')).toHaveTextContent('出しきれていない');
  });

  test('上限を超えていなければ、その知らせは出ない', () => {
    renderPage({ truncated: false });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('決勝の対戦がまだ登録されていなければ、決勝トーナメントのタブに案内が出る', () => {
    renderPage({ koBracket: { kind: 'not-registered' } });

    fireEvent.click(screen.getByRole('button', { name: '決勝トーナメント' }));

    expect(screen.getByText('決勝トーナメントの組み合わせはまだありません')).toBeInTheDocument();
    expect(screen.queryByText('3位決定戦')).not.toBeInTheDocument();
  });

  test('決勝の対戦が想定と違う数なら、件数つきで運営に知らせるよう案内が出る', () => {
    renderPage({ koBracket: { kind: 'unexpected-shape', matchupCount: 5 } });

    fireEvent.click(screen.getByRole('button', { name: '決勝トーナメント' }));

    expect(screen.getByText(/想定と違う形で登録されています（対戦が 5 件）/)).toBeInTheDocument();
    expect(screen.queryByText('3位決定戦')).not.toBeInTheDocument();
  });

  test('決勝の対戦の並び順が重なっていれば、そのことが分かる一言つきで運営に知らせるよう案内が出る', () => {
    renderPage({ koBracket: { kind: 'duplicate-sort-order' } });

    fireEvent.click(screen.getByRole('button', { name: '決勝トーナメント' }));

    expect(
      screen.getByText(
        '決勝トーナメントの組み合わせが、想定と違う形で登録されています（対戦の並び順が重なっています）。運営の方に知らせてください。'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('3位決定戦')).not.toBeInTheDocument();
  });

  test('一番上に「参加者一覧 ◯名 ›」があり、参加者一覧を開ける', () => {
    const { container } = renderPage();

    const link = screen.getByRole('link', { name: '参加者一覧 72名' });
    expect(link).toHaveAttribute('href', '/participants');
    expect(container.firstElementChild?.firstElementChild).toBe(link);
  });
});

describe('段が 2 つある大会（前哨戦と団体戦）', () => {
  const warmup: BracketStage = { ...LEAGUE, id: 'warmup', name: '前哨戦' };
  const battle: BracketStage = { ...LEAGUE, id: 'battle', name: '団体戦', finishedCount: 0 };
  // 同じ 2 チームの対戦が、両方の段にある
  const cards: LeagueCard[] = [
    { ...leagueCards[0], id: 'w', stageId: 'warmup' },
    {
      id: 't',
      stageId: 'battle',
      teamA: 1,
      teamB: 2,
      status: 'waiting',
      matches: [
        {
          id: 'm-battle',
          classLabel: { name: '2部', colorNumber: 2 },
          status: 'waiting',
          teamAPlayers: ['団体の人'],
          teamBPlayers: ['相手の人'],
        },
      ],
    },
  ];
  const two = { cards, stages: [warmup, battle], currentStageId: 'warmup' };
  const openCell = () =>
    fireEvent.click(screen.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' }));

  test('段の名前のタブが 2 つ出て、選んだ段の対戦だけが星取表に入る', () => {
    renderPage(two);

    expect(screen.getByRole('button', { name: '前哨戦' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: '前哨戦の表' })).toBeInTheDocument();
    openCell();
    expect(screen.getByRole('heading', { name: '前哨戦・対戦詳細' })).toBeInTheDocument();
    expect(screen.getByTestId('card-match-m-1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '前哨戦の表に戻る' }));

    fireEvent.click(screen.getByRole('button', { name: '団体戦' }));
    expect(screen.getByRole('heading', { name: '団体戦の表' })).toBeInTheDocument();
    openCell();
    expect(screen.getByTestId('card-match-m-battle')).toBeInTheDocument();
    expect(screen.queryByTestId('card-match-m-1')).not.toBeInTheDocument();
  });

  test('最初に開くタブは「いまの段」', () => {
    renderPage({ ...two, currentStageId: 'battle' });

    expect(screen.getByRole('heading', { name: '団体戦の表' })).toBeInTheDocument();
  });

  test('順位表は段のタブに関係なく、画面のいちばん下に 1 つだけ出る', () => {
    const { container } = renderPage({ ...two, stages: [warmup, battle, KNOCKOUT] });

    for (const name of ['前哨戦', '団体戦', '決勝トーナメント']) {
      fireEvent.click(screen.getByRole('button', { name }));
      const headings = screen.getAllByRole('heading', { name: '順位表（暫定）' });
      expect(headings).toHaveLength(1);
      expect(container.firstElementChild?.lastElementChild).toContainElement(headings[0]);
    }
  });

  test('トーナメントの段が無い大会では「決勝トーナメント」の文字が画面に出ない', () => {
    const { container } = renderPage({ ...two, koBracket: { kind: 'not-registered' } });

    expect(container).not.toHaveTextContent('決勝トーナメント');
  });

  test('タブが 1 つだけなら、タブの列は出さない', () => {
    renderPage({ cards: [cards[0]], stages: [warmup], currentStageId: 'warmup' });

    expect(screen.queryByRole('button', { name: '前哨戦' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '前哨戦の表' })).toBeInTheDocument();
  });
});

describe('順位の公開前（仕様 2026-12-30-fifth-rules.md）', () => {
  test('順位表の代わりに案内が出て、星取表は結果を出さない。自分のチームの札は残る', () => {
    const { gamesWonA, gamesWonB, ...card } = leagueCards[0];
    void gamesWonA;
    void gamesWonB;
    renderPage({ standings: null, cards: [card] });

    expect(screen.getByText('順位は閉会式で発表します')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /勝ち|負け/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/○ 勝ち/)).not.toBeInTheDocument();
    expect(screen.getByText('自分：愛知中央')).toBeInTheDocument();
  });

  test('じゃんけんの案内は、数える試合がすべて終わってから出る', () => {
    const tied = standings.map((row) => ({ ...row, rank: 1 }));
    const { unmount } = renderPage({ standings: tied });
    expect(screen.queryByText(/じゃんけん/)).not.toBeInTheDocument();
    unmount();

    renderPage({ standings: tied, standingsFinal: true });
    expect(screen.getByText('同順位は会場のじゃんけんで決めます')).toBeInTheDocument();
  });

  test('管理者には「参加者にはまだ見えません」を添える', () => {
    renderPage({ standingsAdminOnly: true });

    expect(screen.getByText('参加者にはまだ見えません')).toBeInTheDocument();
  });
});
