import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { LiveChange } from '@/mock/ui/courts/apply-live-change';
import { AppHrefProvider } from '@/mock/ui/app-href';
import { AppShell } from '@/mock/ui/app-shell';
import { CourtsPage } from '@/mock/ui/courts/courts-page';
import { appScoreSyncStore } from '@/mock/ui/courts/use-score-sync';
import type { Court, CourtMatch, CourtTeam } from '@/mock/ui/courts/types';

/** 終わったゲームの札（「第1G：」と太い数字が別の要素なので、札全体の文字で探す）。 */
const chip = (text: string) => (_content: string, element: Element | null) =>
  element?.tagName === 'LI' && element.textContent === text;

/**
 * 画面は読み直し（router.refresh）と、他の人の変化の受け取り（use-live-updates.ts）を使う。
 * どちらも本物は使わず、読み直しの回数を数え、変化は自分で届ける。
 */
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => '/courts',
}));

type LiveConnection = 'connecting' | 'live' | 'down';
const liveMock = vi.hoisted(() => ({
  handlers: null as { onChange: (change: LiveChange) => void; onConnected: () => void } | null,
  setConnection: null as ((connection: LiveConnection) => void) | null,
}));
vi.mock('@/mock/ui/courts/use-live-updates', async () => {
  const { useState } = await import('react');
  return {
    useLiveUpdates: (handlers: NonNullable<typeof liveMock.handlers>) => {
      liveMock.handlers = handlers;
      const [connection, setConnection] = useState<LiveConnection>('connecting');
      liveMock.setConnection = setConnection;
      return connection;
    },
  };
});

/**
 * ＋−を押すと保存の入口（use-score-sync.ts）へ実際に fetch する。
 * ここでは画面の動き（表示・連打・呼出中の昇格）だけを見たいので、
 * 送信そのものは常に成功したことにしておく（送る・送り直す仕組み自体の確認は
 * use-score-sync.test.tsx が担当する）。
 */
beforeEach(() => {
  refresh.mockClear();
  liveMock.handlers = null;
  // 送れていない点の預かり場所はアプリ全体で 1 つ。前のテストの点を持ち越さない。
  appScoreSyncStore.dispose();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
  );
});

afterEach(() => {
  appScoreSyncStore.dispose();
  vi.unstubAllGlobals();
});

/**
 * このファイルの試合は、ことわりが無い限り**自分（p-me）が担当**。ほとんどのテストは ＋ − を押す前提で、
 * 担当を取る手順（「入力を担当する」）は「入力の担当」のテストで確かめる。
 */
const MINE = {
  scorerParticipantId: 'p-me',
  scorerClaimedAt: '2026-10-14T01:00:00+00:00',
  scoreSavedAtByGame: {},
} as const;

function team(overrides: Partial<CourtTeam> = {}): CourtTeam {
  return { teamNumber: 1, players: [], slotLabel: null, ...overrides };
}

/**
 * 8 面ぶんの見本の値を自前で組む（`/courts` は DB につながったので、固定の
 * sample-data.ts はもう無い。`/me` と同じ形。src/ui/me/my-page.test.tsx）。
 */
function buildCourts(): CourtFixture[] {
  return [
    {
      // 予選（上限1ゲーム）。20-19 から始まる。押せば数字が動く。
      courtNumber: 1,
      live: {
        matchId: 'match-1',
        classLabel: { name: '1部', colorNumber: 1 },
        roundLabel: '予選 1回戦',
        teamA: team({ teamNumber: 1, players: ['佐々木', '井上'] }),
        teamB: team({ teamNumber: 2, players: ['田中', '木村'] }),
        isMine: false,
        scores: [{ gameNumber: 1, sideAScore: 20, sideBScore: 19 }],
        maxGameCount: 1,
      },
      next: {
        matchId: 'match-1-next',
        classLabel: { name: '2部', colorNumber: 2 },
        roundLabel: '予選 2回戦',
        teamA: team({ teamNumber: 3, players: ['川口', '浜田'] }),
        teamB: team({ teamNumber: 4, players: ['小林', '西村'] }),
        isMine: false,
        maxGameCount: 1,
      },
    },
    {
      courtNumber: 2,
      live: {
        matchId: 'match-2',
        classLabel: { name: '2部', colorNumber: 2 },
        roundLabel: '予選 1回戦',
        teamA: team({ teamNumber: 3, players: ['山田', '中川'] }),
        teamB: team({ teamNumber: 4, players: ['清水', '岡本'] }),
        isMine: false,
        scores: [{ gameNumber: 1, sideAScore: 14, sideBScore: 11 }],
        maxGameCount: 1,
      },
      next: null,
    },
    {
      // 0対0のまま。「まだ点が入っていません」を確かめる。自分の試合。
      courtNumber: 3,
      live: {
        matchId: 'match-3',
        classLabel: { name: '3部', colorNumber: 3 },
        roundLabel: '予選 2回戦',
        teamA: team({ teamNumber: 1, players: ['鈴木', '高橋'] }),
        teamB: team({ teamNumber: 2, players: ['伊藤', '渡辺'] }),
        isMine: true,
        scores: [],
        maxGameCount: 1,
      },
      next: null,
    },
    {
      // 「＋」の連打テストに使う。加藤・斎藤（B）5点。
      courtNumber: 4,
      live: {
        matchId: 'match-4',
        classLabel: { name: '1部', colorNumber: 1 },
        roundLabel: '予選 2回戦',
        teamA: team({ teamNumber: 3, players: ['松本', '中村'] }),
        teamB: team({ teamNumber: 4, players: ['加藤', '斎藤'] }),
        isMine: false,
        scores: [{ gameNumber: 1, sideAScore: 8, sideBScore: 5 }],
        maxGameCount: 1,
      },
      next: {
        matchId: 'match-4-next',
        classLabel: { name: '1部', colorNumber: 1 },
        roundLabel: '予選 3回戦',
        teamA: team({ teamNumber: 1, players: ['吉田', '山口'] }),
        teamB: team({ teamNumber: 2, players: ['佐藤', '森'] }),
        isMine: false,
        maxGameCount: 1,
      },
    },
    {
      // 決勝（上限3ゲーム）。第2ゲームまで入っている（5-8 進行中）。
      courtNumber: 5,
      live: {
        matchId: 'match-5',
        classLabel: { name: '2部', colorNumber: 2 },
        roundLabel: '決勝トーナメント 準決勝',
        teamA: team({ teamNumber: 1, players: ['石川', '前田'] }),
        teamB: team({ teamNumber: 2, players: ['藤田', '岡田'] }),
        isMine: false,
        scores: [
          { gameNumber: 1, sideAScore: 21, sideBScore: 19 },
          { gameNumber: 2, sideAScore: 5, sideBScore: 8 },
        ],
        maxGameCount: 3,
      },
      next: null,
    },
    {
      // 決勝（上限3ゲーム）。1-1 で同点。
      courtNumber: 6,
      live: {
        matchId: 'match-6',
        classLabel: { name: '3部', colorNumber: 3 },
        roundLabel: '決勝トーナメント 準決勝',
        teamA: team({ teamNumber: 3, players: ['長谷川', '五十嵐'] }),
        teamB: team({ teamNumber: 4, players: ['小早川', '日下部'] }),
        isMine: false,
        scores: [
          { gameNumber: 1, sideAScore: 21, sideBScore: 19 },
          { gameNumber: 2, sideAScore: 15, sideBScore: 21 },
        ],
        maxGameCount: 3,
      },
      next: null,
    },
    {
      // 呼出中。選手（canInput）なら次の試合の枠が出る。
      courtNumber: 7,
      live: null,
      next: {
        matchId: 'match-7-next',
        classLabel: { name: '1部', colorNumber: 1 },
        roundLabel: '予選 4回戦',
        teamA: team({ teamNumber: 3, players: ['斉藤', '坂本'] }),
        teamB: team({ teamNumber: 4, players: ['遠藤', '青木'] }),
        isMine: true,
        maxGameCount: 1,
      },
    },
  ];
}

/**
 * コートのカードの形で書いた見本を、画面が受け取る試合の一覧（`CourtMatch[]`）に直す。
 * 順番は並びの先頭から 1, 2, ... を振る（進行中が先、次の試合が後）。
 */
type CourtFixture = Pick<Court, 'courtNumber' | 'live' | 'next'>;

function boardFromCourts(courts: CourtFixture[]): CourtMatch[] {
  return courts.flatMap((court) => {
    const matches: CourtMatch[] = [];
    if (court.live) {
      matches.push({
        ...court.live,
        status: 'live',
        courtNumber: court.courtNumber,
        orderInCourt: 1,
        finishedAt: null,
        ...MINE,
        reopened: false,
        ending: 'normal',
      });
    }
    if (court.next) {
      matches.push({
        ...court.next,
        status: 'waiting',
        courtNumber: court.courtNumber,
        orderInCourt: 2,
        finishedAt: null,
        ...MINE,
        reopened: false,
        ending: 'normal',
        scores: [],
      });
    }
    return matches;
  });
}

type PageOverrides = Partial<Omit<React.ComponentProps<typeof CourtsPage>, 'board'>> & {
  courts?: CourtFixture[];
  board?: CourtMatch[];
};

function renderPage({ courts = buildCourts(), board, ...overrides }: PageOverrides = {}) {
  return render(
    <CourtsPage
      board={board ?? boardFromCourts(courts)}
      stageLabel="予選リーグ"
      completedMatches={2}
      totalMatches={48}
      canInput
      emptyReason={null}
      truncated={false}
      myParticipantId="p-me"
      scorerLabels={{ 'p-me': '愛知南のたろう', 'p-jiro': '愛知北のじろう' }}
      {...overrides}
    />
  );
}

describe('CourtsPage', () => {
  test('「結果LIVE」「コートの状況」の見出しは出さない（下のメニューに同じ文字がある）', () => {
    renderPage();

    expect(screen.queryByRole('heading', { name: '結果LIVE' })).not.toBeInTheDocument();
    expect(screen.queryByText('結果LIVE')).not.toBeInTheDocument();
    expect(screen.queryByText('コートの状況')).not.toBeInTheDocument();
  });

  describe('上の 1 行（大会名と、いまの段・消化数）', () => {
    function renderInShell(props: Partial<ComponentProps<typeof CourtsPage>> = {}) {
      return render(
        <AppShell title="エリア対抗カップ 2027">
          <CourtsPage
            board={[]}
            stageLabel="予選リーグ"
            completedMatches={1}
            totalMatches={3}
            canInput
            emptyReason={null}
            truncated={false}
            myParticipantId={null}
            scorerLabels={{}}
            {...props}
          />
        </AppShell>
      );
    }

    test('大会名と「予選リーグ 1/3 試合」が上のバーの 1 行に並ぶ', () => {
      renderInShell();

      const title = screen.getByRole('heading', { name: 'エリア対抗カップ 2027' });
      const bar = title.closest('div')!.parentElement!;
      expect(bar).toHaveTextContent('エリア対抗カップ 2027');
      expect(bar).toHaveTextContent('予選リーグ 1/3 試合');
    });

    test('決勝トーナメントに切り替わったラベルもそのまま出る', () => {
      renderInShell({ stageLabel: '決勝トーナメント', completedMatches: 0, totalMatches: 3 });

      expect(screen.getByText(/決勝トーナメント/)).toHaveTextContent('決勝トーナメント 0/3 試合');
    });

    test('この画面を離れる（外す）と、上のバーの右端は空に戻る', () => {
      const { rerender } = renderInShell();
      expect(screen.getByText(/予選リーグ/)).toBeInTheDocument();

      rerender(<AppShell title="エリア対抗カップ 2027">別の画面</AppShell>);

      expect(screen.queryByText(/予選リーグ/)).not.toBeInTheDocument();
    });
  });

  test('選手にも「試合の終了はまだ記録されません」の帯は出ない（終了が記録されるようになった）', () => {
    renderPage({ canInput: true });

    expect(screen.queryByText(/試合の終了はまだ記録されません/)).not.toBeInTheDocument();
  });

  test('観戦者には帯が出ない', () => {
    renderPage({ canInput: false });

    expect(
      screen.queryByText('試合の終了はまだ記録されません（点は保存されます）')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('入れた点はまだ保存されません（画面を閉じると消えます）')
    ).not.toBeInTheDocument();
  });

  test('渡されたコートの数だけカードが出る（8 枚に固定しない）', () => {
    renderPage();

    for (let courtNumber = 1; courtNumber <= 7; courtNumber += 1) {
      expect(screen.getByTestId(`court-card-${courtNumber}`)).toBeInTheDocument();
    }
    expect(screen.getAllByTestId(/^court-card-/)).toHaveLength(7);
  });

  test('9・10 番のコートだけが渡されたら、その 2 枚だけが出る（番号の飛んだ並びのまま）', () => {
    const courts: CourtFixture[] = [9, 10].map((courtNumber) => ({
      courtNumber,
      live: null,
      next: {
        matchId: `match-${courtNumber}-next`,
        classLabel: { name: '1部', colorNumber: 1 },
        roundLabel: '予選 1回戦',
        teamA: team({ players: ['斉藤', '坂本'] }),
        teamB: team({ players: ['遠藤', '青木'] }),
        isMine: false,
        maxGameCount: 1,
      },
    }));
    renderPage({ courts });

    expect(screen.getAllByTestId(/^court-card-/).map((card) => card.dataset.testid)).toEqual([
      'court-card-9',
      'court-card-10',
    ]);
  });

  describe('コートのカードが 0 枚のとき、理由ごとの案内を出す', () => {
    test('コートがまだ決まっていないとき「コートがまだ決まっていません」', () => {
      // コートが決まっていない試合だけが残っている
      renderPage({
        board: boardFromCourts([{ courtNumber: 1, live: null, next: buildCourts()[0].next }]).map(
          (match) => ({ ...match, courtNumber: null })
        ),
        emptyReason: 'courts-undecided',
      });

      expect(screen.getByText('コートがまだ決まっていません')).toBeInTheDocument();
      expect(screen.queryByText('全部終わりました')).not.toBeInTheDocument();
    });

    test('全部終わったとき「全部終わりました」と、対戦表へのリンクが出る', () => {
      renderPage({ courts: [], emptyReason: 'all-finished' });

      expect(screen.getByText('全部終わりました')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /対戦表/ })).toHaveAttribute('href', '/bracket');
      expect(screen.queryByText('コートがまだ決まっていません')).not.toBeInTheDocument();
    });

    test('試合が 1 つも登録されていないときは、別の文面で案内する', () => {
      renderPage({ courts: [], emptyReason: 'no-matches' });

      expect(screen.getByText('まだ試合が登録されていません')).toBeInTheDocument();
      expect(screen.queryByText('全部終わりました')).not.toBeInTheDocument();
      expect(screen.queryByText('コートがまだ決まっていません')).not.toBeInTheDocument();
    });

    test('カードがあるときは案内を出さない', () => {
      renderPage();

      expect(screen.queryByText('コートがまだ決まっていません')).not.toBeInTheDocument();
      expect(screen.queryByText('全部終わりました')).not.toBeInTheDocument();
    });
  });

  describe('読み込みが上限を超えたとき', () => {
    test('黙らず、出しきれていないかもしれないと日本語で知らせる', () => {
      renderPage({ truncated: true });

      expect(screen.getByRole('alert')).toHaveTextContent('出しきれていない');
    });

    test('超えていなければ知らせない', () => {
      renderPage({ truncated: false });

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  test('「＋」を押すと得点が1増える', () => {
    renderPage();
    const card = screen.getByTestId('court-card-1');

    expect(within(card).getByText('20')).toBeInTheDocument();

    fireEvent.click(
      within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
    );
    expect(within(card).getByText('21')).toBeInTheDocument();
  });

  test('「−」を押すと得点が1減る', () => {
    renderPage();
    const card = screen.getByTestId('court-card-1');

    expect(within(card).getByText('19')).toBeInTheDocument();

    fireEvent.click(
      within(card).getByRole('button', { name: '田中・木村の第1ゲームの得点を1減らす' })
    );
    expect(within(card).getByText('18')).toBeInTheDocument();
  });

  test('「−」を押しても0より下にはならない', () => {
    renderPage();
    const card = screen.getByTestId('court-card-4');

    for (let i = 0; i < 10; i += 1) {
      fireEvent.click(
        within(card).getByRole('button', { name: '加藤・斎藤の第1ゲームの得点を1減らす' })
      );
    }
    expect(within(card).getByText('0')).toBeInTheDocument();
  });

  test('コートごとに得点の増減が独立している（他のコートに影響しない）', () => {
    renderPage();
    const card1 = screen.getByTestId('court-card-1');
    const card2 = screen.getByTestId('court-card-2');

    fireEvent.click(
      within(card1).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
    );

    expect(within(card1).getByText('21')).toBeInTheDocument();
    expect(within(card2).getByText('14')).toBeInTheDocument();
  });

  test('決勝（上限3ゲーム）は、第2ゲームの枠に既に入っている点をそのまま押して動かせる', () => {
    renderPage();
    const card = screen.getByTestId('court-card-5');

    // いま入れているのは第2ゲーム。終わった第1ゲームは上の札に出る
    expect(within(card).getByText('第2ゲーム')).toBeInTheDocument();
    expect(within(card).getByText(chip('第1G：21-19'))).toBeInTheDocument();
    expect(within(card).queryByText('第3ゲーム')).not.toBeInTheDocument();

    fireEvent.click(
      within(card).getByRole('button', { name: '藤田・岡田の第2ゲームの得点を1増やす' })
    );
    expect(within(card).getByText('9')).toBeInTheDocument();
  });

  test('勝ちゲーム数に差が付いていれば「試合終了」→確認画面の「OK」で試合終了になる', () => {
    renderPage();
    const card = screen.getByTestId('court-card-4');

    fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
    expect(screen.getByText('この試合を終了します')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(within(card).getByText('終了')).toBeInTheDocument();
    expect(within(card).getByTestId('court-status')).not.toHaveTextContent('試合中');
    expect(within(card).queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
    // 終わった試合も、最後のゲームの点は枠に残る
    expect(within(card).getByText('8')).toBeInTheDocument();
    expect(within(card).getByText('5')).toBeInTheDocument();
    expect(within(card).getByText(/勝ち/)).toBeInTheDocument();
    expect(within(card).getByText(/1-0/)).toBeInTheDocument();
  });

  test('確認画面で「戻る」を押すと何も変わらずに閉じる', () => {
    renderPage();
    const card = screen.getByTestId('court-card-4');

    fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
    fireEvent.click(screen.getByRole('button', { name: '戻る' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
  });

  test('0対0のコートで「試合終了」を押すと「まだ点が入っていません」と出て、確認画面は出ない', () => {
    renderPage();
    const card = screen.getByTestId('court-card-3');

    fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));

    expect(within(card).getByRole('status')).toHaveTextContent('まだ点が入っていません');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('同点（勝ちゲーム数が同数）のコートで「ここで試合終了」を押すと「同点では終了できません」と出る', () => {
    renderPage();
    const card = screen.getByTestId('court-card-6');

    fireEvent.click(within(card).getByRole('button', { name: 'ここで試合終了' }));

    expect(within(card).getByRole('status')).toHaveTextContent('同点では終了できません');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('canInput が false（観戦者）', () => {
    test('どのコートにも「−」「＋」「試合終了」が出ない', () => {
      renderPage({ canInput: false });

      expect(screen.queryByRole('button', { name: /得点を1増やす/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /得点を1減らす/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
    });

    test('得点は数字で見える', () => {
      renderPage({ canInput: false });
      const card = screen.getByTestId('court-card-1');

      expect(within(card).getByText('20')).toBeInTheDocument();
      expect(within(card).getByText('19')).toBeInTheDocument();
    });

    test('呼出中のコートに枠は出ない（今までどおり見るだけ）', () => {
      renderPage({ canInput: false });
      const card = screen.getByTestId('court-card-7');

      expect(within(card).getByText('呼出中')).toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: /得点を1増やす/ })).not.toBeInTheDocument();
    });
  });

  describe('保存（use-score-sync.ts を通して入口に送る）', () => {
    test('「＋」を押すと、そのゲームの今の点数が保存の入口に送られる', async () => {
      renderPage();
      const card = screen.getByTestId('court-card-1');

      fireEvent.click(
        within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
      );

      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1));
      const [url, init] = vi.mocked(fetch).mock.calls[0];
      expect(url).toBe('/api/matches/match-1/scores');
      expect(JSON.parse(init?.body as string)).toEqual({
        gameNumber: 1,
        sideAScore: 21,
        sideBScore: 19,
      });
    });

    test('描き直される前に「＋」を10回押しても1点も落とさず、最後に送る点数も10増えた値になる', async () => {
      renderPage();
      const card = screen.getByTestId('court-card-4');
      const plus = within(card).getByRole('button', {
        name: '加藤・斎藤の第1ゲームの得点を1増やす',
      });

      // 1 つの act の中で押すと、10 回押し終わるまで描き直されない（いちばん厳しい連打）
      act(() => {
        for (let i = 0; i < 10; i += 1) fireEvent.click(plus);
      });

      expect(within(card).getByText('15', { exact: true })).toBeInTheDocument();
      await waitFor(() => {
        const calls = vi.mocked(fetch).mock.calls;
        expect(JSON.parse(calls[calls.length - 1][1]?.body as string)).toEqual({
          gameNumber: 1,
          sideAScore: 8,
          sideBScore: 15,
        });
      });
    });

    test('保存に失敗すると「保存できていません」の案内が出る', async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      renderPage();
      const card = screen.getByTestId('court-card-1');

      fireEvent.click(
        within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
      );

      await waitFor(() =>
        expect(within(card).getByRole('status')).toHaveTextContent('保存できていません')
      );
    });
  });

  describe('呼出中のコートで選手が点を入れる', () => {
    test('次の試合の枠が出て、押せる', () => {
      renderPage();
      const card = screen.getByTestId('court-card-7');

      expect(screen.getByText('呼出中')).toBeInTheDocument();
      expect(
        within(card).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1増やす' })
      ).toBeInTheDocument();
    });

    test('最初の1点で「試合中」の見た目に切り替わる', () => {
      renderPage();
      const card = screen.getByTestId('court-card-7');

      fireEvent.click(
        within(card).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1増やす' })
      );

      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      expect(within(card).queryByText('呼出中')).not.toBeInTheDocument();
      expect(within(card).getByText('1', { exact: true })).toBeInTheDocument();
    });

    test('1点入れてから0対0に戻しても、「試合中」の見た目のまま（入口の側も呼出中に戻さない）', () => {
      renderPage();
      const card = screen.getByTestId('court-card-7');

      fireEvent.click(
        within(card).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1増やす' })
      );
      fireEvent.click(
        within(card).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1減らす' })
      );

      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      expect(within(card).queryByText('呼出中')).not.toBeInTheDocument();
    });

    test('最初の1点も保存の入口に送られる', async () => {
      renderPage();
      const card = screen.getByTestId('court-card-7');

      fireEvent.click(
        within(card).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1増やす' })
      );

      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1));
      const [url, init] = vi.mocked(fetch).mock.calls[0];
      expect(url).toBe('/api/matches/match-7-next/scores');
      expect(JSON.parse(init?.body as string)).toEqual({
        gameNumber: 1,
        sideAScore: 1,
        sideBScore: 0,
      });
    });
  });

  // 仕様 2026-10-04: 送れていない点は、結果LIVE の画面より長生きする。
  // 下のメニューで別の画面に移る = この画面を外す（unmount）、戻る = 作り直す（render）。
  describe('別の画面に移っても、送れていない点を預かる', () => {
    const PLUS_COURT_1 = '佐々木・井上の第1ゲームの得点を1増やす';

    test('送れない状態で「＋」を押して画面を外しても、送り直しを続けて保存の入口に届く', async () => {
      vi.mocked(fetch)
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      const first = renderPage();
      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: PLUS_COURT_1 })
      );
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1));

      first.unmount();

      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2), { timeout: 3000 });
      expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]?.body as string)).toEqual({
        gameNumber: 1,
        sideAScore: 21,
        sideBScore: 19,
      });
    });

    test('送れていない点があるまま結果LIVE に戻ると、押した数字のまま「保存できていません」が出る', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      const first = renderPage();
      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: PLUS_COURT_1 })
      );
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByRole('status')).toHaveTextContent(
          '保存できていません'
        )
      );
      first.unmount();

      // サーバーから読み直した数字は、まだ押す前の 20-19
      renderPage();
      const card = screen.getByTestId('court-card-1');

      expect(within(card).getByText('21', { exact: true })).toBeInTheDocument();
      expect(within(card).queryByText('20', { exact: true })).not.toBeInTheDocument();
      expect(within(card).getByRole('status')).toHaveTextContent('保存できていません');
    });

    test('別の画面にいる間に保存できたら、戻ったとき「保存できていません」は出ていない', async () => {
      vi.mocked(fetch)
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      const first = renderPage();
      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: PLUS_COURT_1 })
      );
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByRole('status')).toBeInTheDocument()
      );
      first.unmount();
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2), { timeout: 3000 });
      // 返事が預かり場所に反映されるのを待つ
      await act(async () => {
        await Promise.resolve();
      });

      // サーバーは保存された 21-19 を返す
      const courts = buildCourts();
      courts[0].live!.scores = [{ gameNumber: 1, sideAScore: 21, sideBScore: 19 }];
      renderPage({ courts });
      const card = screen.getByTestId('court-card-1');

      expect(within(card).getByText('21', { exact: true })).toBeInTheDocument();
      expect(within(card).queryByRole('status')).not.toBeInTheDocument();
      expect(screen.queryByText(/保存できていません/)).not.toBeInTheDocument();
    });

    test('呼出中のコートで入れた最初の 1 点が送れていないまま戻ると、「試合中」の見た目で数字が残る', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      const first = renderPage();
      fireEvent.click(
        within(screen.getByTestId('court-card-7')).getByRole('button', {
          name: '斉藤・坂本の第1ゲームの得点を1増やす',
        })
      );
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-7')).getByRole('status')).toBeInTheDocument()
      );
      first.unmount();

      renderPage();
      const card = screen.getByTestId('court-card-7');

      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      expect(within(card).getByText('1', { exact: true })).toBeInTheDocument();
      expect(within(card).getByRole('status')).toHaveTextContent('保存できていません');
    });

    test('呼出中のコートで 1 点入れて 0 対 0 に戻し、送れていないまま戻っても「試合中」の見た目のまま', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      const first = renderPage();
      const firstCard = screen.getByTestId('court-card-7');
      fireEvent.click(
        within(firstCard).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1増やす' })
      );
      fireEvent.click(
        within(firstCard).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1減らす' })
      );
      await waitFor(() => expect(within(firstCard).getByRole('status')).toBeInTheDocument());
      expect(within(firstCard).getByTestId('court-status')).toHaveTextContent('試合中');
      first.unmount();

      renderPage();
      const card = screen.getByTestId('court-card-7');

      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      expect(within(card).queryByText('呼出中')).not.toBeInTheDocument();
      expect(within(card).getByRole('status')).toHaveTextContent('保存できていません');
    });

    // 送れていない点が残ったまま別の人として入り直した場合（docs/specs/2026-10-14-match-scorer.md の ⑪）
    test('送れていない点が残ったまま別の人として開き直すと、その点は送らず、カードに ⑧ と同じ知らせが出る', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      const first = renderPage();
      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: PLUS_COURT_1 })
      );
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByRole('status')).toBeInTheDocument()
      );
      first.unmount();
      vi.mocked(fetch).mockReset();
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ ok: true })));

      renderPage({ myParticipantId: 'p-jiro' });
      const card = screen.getByTestId('court-card-1');

      const notice = within(card).getByRole('alert');
      expect(notice).toHaveTextContent(
        '別の人として入り直したため、前の人が押した点は送っていません。'
      );
      expect(notice).toHaveTextContent('送れなかった点：第1ゲーム 21-');
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(
        vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/scores'))
      ).toEqual([]);
    });

    // 選手として押した点が送れないまま、観戦者として入り直して結果LIVE を開いた場合。
    // 観戦者は点を入れないので、預かっている数字も案内も混ぜない。
    test('選手として押した点が送れていないまま観戦者で開いても、数字も「保存できていません」も混ざらない', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      const first = renderPage();
      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: PLUS_COURT_1 })
      );
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByRole('status')).toBeInTheDocument()
      );
      first.unmount();

      renderPage({ canInput: false });
      const card = screen.getByTestId('court-card-1');

      expect(within(card).getByText('20', { exact: true })).toBeInTheDocument();
      expect(within(card).queryByText('21', { exact: true })).not.toBeInTheDocument();
      expect(screen.queryByText(/保存できていません/)).not.toBeInTheDocument();
    });
  });

  /**
   * 「試合終了」→「OK」で、終了を預かり場所（use-score-sync.ts）に載せる。
   * 送れていない点があれば、点が届いてから終了を送る。押したら「終了を送っています」を出し、
   * 記録されたらそのコートは次の試合に切り替わる。
   */
  describe('試合の終了を送る', () => {
    type Handler = () => Promise<Response>;

    function ok(): Promise<Response> {
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    }

    /** 点の保存（/scores）と終了（/result）の返事を、宛先ごとに決める。 */
    function routeFetch(handlers: { scores?: Handler; result?: Handler }) {
      vi.mocked(fetch).mockImplementation((input) => {
        const url = String(input);
        if (url.endsWith('/scores')) return (handlers.scores ?? ok)();
        if (url.endsWith('/result')) return (handlers.result ?? ok)();
        throw new Error(`想定外の宛先: ${url}`);
      });
    }

    function calledUrls() {
      return vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    }

    function finishCourt1() {
      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    }

    function pressPlusOnCourt1() {
      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', {
          name: '佐々木・井上の第1ゲームの得点を1増やす',
        })
      );
    }

    test('確認画面を開いただけ、戻っただけでは、終了を送らない', () => {
      routeFetch({});
      renderPage();

      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: '試合終了' })
      );
      fireEvent.click(screen.getByRole('button', { name: '戻る' }));

      expect(calledUrls()).toEqual([]);
    });

    test('OK を押すと終了を送り、送っている間は「終了を送っています」と終わった見た目になる', async () => {
      routeFetch({ result: () => new Promise(() => {}) });
      renderPage();

      finishCourt1();

      const card = screen.getByTestId('court-card-1');
      expect(within(card).getByRole('status')).toHaveTextContent('終了を送っています');
      expect(within(card).getByText('終了')).toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
      expect(calledUrls()).toEqual(['/api/matches/match-1/result']);
    });

    test('終了が記録されると、そのコートは次の試合に切り替わり、終えた試合は1つ前に移る（読み直さない）', async () => {
      routeFetch({});
      renderPage();

      finishCourt1();

      // 終わった試合（佐々木・井上）は「1つ前」に移り、今の試合の枠は次の試合の呼出中になる
      await waitFor(() => expect(screen.getByTestId('previous-match-1')).toBeInTheDocument());
      const card = screen.getByTestId('court-card-1');
      expect(screen.getByTestId('previous-match-1')).toHaveTextContent('佐々木');
      expect(within(card).getByText('呼出中')).toBeInTheDocument();
      expect(within(card).getByTestId('court-status')).not.toHaveTextContent('試合中');
      expect(within(card).getByText('川口')).toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
    });

    test('棄権を選んで OK すると、その側つきで終了を送り、記録されると1つ前に相手の勝ちと棄権が出る', async () => {
      routeFetch({});
      renderPage();

      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
      fireEvent.click(screen.getByRole('button', { name: '佐々木・井上が棄権' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));

      const [, init] = vi.mocked(fetch).mock.calls[0];
      expect(JSON.parse(init?.body as string)).toEqual({ retiredSide: 'A' });
      await waitFor(() => expect(screen.getByTestId('previous-match-1')).toBeInTheDocument());
      const previous = screen.getByTestId('previous-match-1');
      expect(within(previous).getByText('（佐々木・井上 棄権）')).toBeInTheDocument();
    });

    test('他の人が先に棄権なしで終了していたら、こちらで選んだ棄権で上書きしない（記録どおりに出す）', async () => {
      let resolveResult!: (response: Response) => void;
      routeFetch({ result: () => new Promise((resolve) => (resolveResult = resolve)) });
      renderPage();

      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
      fireEvent.click(screen.getByRole('button', { name: '佐々木・井上が棄権' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(calledUrls()).toEqual(['/api/matches/match-1/result']));

      // 先に別の端末が棄権なしで終了していた。入口は「もう終わっている」ので何も変えずに成功を返す
      act(() =>
        liveMock.handlers!.onChange({
          kind: 'match',
          matchId: 'match-1',
          status: 'done',
          courtNumber: 1,
          orderInCourt: 1,
          finishedAt: '2026-10-09T01:00:00+00:00',
          maxGameCount: 1,
          ending: 'normal',
          ...MINE,
        })
      );
      await act(async () => resolveResult(new Response(JSON.stringify({ ok: true }))));

      const previous = screen.getByTestId('previous-match-1');
      expect(within(previous).queryByText(/棄権/)).not.toBeInTheDocument();
    });

    test('自動更新が止まっていても、終了が記録された本人の画面はその場で切り替わる', async () => {
      routeFetch({});
      renderPage();
      act(() => liveMock.setConnection!('down'));

      finishCourt1();

      await waitFor(() => expect(screen.getByTestId('previous-match-1')).toBeInTheDocument());
      expect(
        within(screen.getByTestId('court-card-1')).queryByText('LIVE')
      ).not.toBeInTheDocument();
    });

    test('送れていない点があるまま終了を押すと、点の案内と「終了を送っています」が出て、点が届くまで終了は送らない', async () => {
      let attempt = 0;
      routeFetch({
        scores: () => {
          attempt += 1;
          return attempt === 1 ? Promise.reject(new Error('network down')) : ok();
        },
      });
      renderPage();
      pressPlusOnCourt1();
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByRole('status')).toHaveTextContent(
          '保存できていません'
        )
      );

      finishCourt1();

      const card = screen.getByTestId('court-card-1');
      expect(within(card).getByRole('status')).toHaveTextContent('保存できていません');
      expect(within(card).getByRole('status')).toHaveTextContent('終了を送っています');
      expect(calledUrls()).toEqual(['/api/matches/match-1/scores']);

      // 点の送り直しが成功したあとで、終了が送られる
      await waitFor(
        () =>
          expect(calledUrls()).toEqual([
            '/api/matches/match-1/scores',
            '/api/matches/match-1/scores',
            '/api/matches/match-1/result',
          ]),
        { timeout: 3000 }
      );
    });

    test('終了を入口に断られたら、日本語の理由が出て、もう一度「試合終了」を押せる', async () => {
      routeFetch({
        result: () =>
          Promise.resolve(
            new Response(JSON.stringify({ error: '同点では終了できません。' }), { status: 400 })
          ),
      });
      renderPage();

      finishCourt1();

      const card = screen.getByTestId('court-card-1');
      await waitFor(() =>
        expect(within(card).getByRole('status')).toHaveTextContent('同点では終了できません。')
      );
      expect(within(card).getByRole('status')).not.toHaveTextContent('終了を送っています');
      expect(within(card).getByRole('button', { name: '試合終了' })).toBeInTheDocument();
      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
    });

    test('観戦者には、終了を送る仕組みが働かない（ボタンが出ない）', () => {
      routeFetch({});
      renderPage({ canInput: false });

      expect(screen.queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
      expect(calledUrls()).toEqual([]);
    });
  });

  /**
   * 他の人の点や試合の変化が、その場で映る（use-live-updates.ts が届ける）。
   * 届いた行だけを当てる。画面全体は読み直さない（router.refresh を呼ばない）。
   */
  describe('他の人の変化がその場で映る', () => {
    function deliver(change: LiveChange) {
      act(() => liveMock.handlers!.onChange(change));
    }

    function score(matchId: string, sideAScore: number, sideBScore: number): LiveChange {
      return { kind: 'score', matchId, gameNumber: 1, sideAScore, sideBScore, savedAt: null };
    }

    test('他の人が入れた点が届くと、開き直さなくても数字が変わる。画面は読み直さない', async () => {
      renderPage({ canInput: false });
      const card = screen.getByTestId('court-card-1');
      expect(within(card).getByText('20')).toBeInTheDocument();

      deliver(score('match-1', 21, 19));

      expect(within(card).getByText('21')).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(refresh).not.toHaveBeenCalled();
    });

    test('観戦者にも映る', () => {
      renderPage({ canInput: false });

      deliver(score('match-2', 15, 11));

      const card = screen.getByTestId('court-card-2');
      expect(within(card).getByText('15')).toBeInTheDocument();
      expect(within(card).getByText('11')).toBeInTheDocument();
    });

    test('選手にも映る', () => {
      renderPage({ canInput: true });

      deliver(score('match-2', 15, 11));

      expect(within(screen.getByTestId('court-card-2')).getByText('15')).toBeInTheDocument();
    });

    test('点が何回変わっても、そのたびに読み直さない', async () => {
      renderPage({ canInput: false });

      for (let point = 21; point <= 40; point += 1) deliver(score('match-1', point, 19));

      expect(within(screen.getByTestId('court-card-1')).getByText('40')).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(refresh).not.toHaveBeenCalled();
    });

    test('送れていない手元の点は、届いた古い点で上書きされない', async () => {
      // 保存の返事が来ない（送信中のまま）状態にする
      vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
      renderPage({ canInput: true });
      const card = screen.getByTestId('court-card-1');

      fireEvent.click(
        within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
      );
      expect(within(card).getByText('21')).toBeInTheDocument();

      // 届いたのは少し前の点（20）
      deliver(score('match-1', 20, 19));

      expect(within(card).getByText('21')).toBeInTheDocument();
    });

    test('手元に無い試合の変化が届いたら、1 回だけ読み直す（続けて届いても 1 回）', async () => {
      renderPage();

      deliver(score('somewhere-else', 3, 1));
      deliver({
        kind: 'match',
        matchId: 'somewhere-else-2',
        status: 'live',
        courtNumber: 9,
        orderInCourt: 1,
        finishedAt: null,
        maxGameCount: 1,
        ending: 'normal',
        ...MINE,
      });

      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    test('次の試合が始まると、そのコートが進行中の表示に切り替わる', () => {
      renderPage({ canInput: false });
      expect(within(screen.getByTestId('court-card-1')).getByText('佐々木')).toBeInTheDocument();

      // コート 1: いまの試合が終わる → 次の試合が始まる
      deliver({
        kind: 'match',
        matchId: 'match-1',
        status: 'done',
        courtNumber: 1,
        orderInCourt: 1,
        finishedAt: '2026-10-09T01:00:00+00:00',
        maxGameCount: 1,
        ending: 'normal',
        ...MINE,
      });
      deliver({
        kind: 'match',
        matchId: 'match-1-next',
        status: 'live',
        courtNumber: 1,
        orderInCourt: 2,
        finishedAt: null,
        maxGameCount: 1,
        ending: 'normal',
        ...MINE,
      });

      // 進行中になった試合（元の「次」）の2部・川口・浜田が出る。終わった試合は「1つ前」に移る
      const card = screen.getByTestId('court-card-1');
      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      expect(within(card).getByText('2部')).toBeInTheDocument();
      expect(within(card).getByText('川口')).toBeInTheDocument();
      // 観戦者に 1 つ前は出さない
      expect(screen.queryByTestId('previous-match-1')).not.toBeInTheDocument();
    });

    test('試合が終わると、そのコートは次の試合の呼出中に切り替わる', () => {
      renderPage({ canInput: false });

      deliver({
        kind: 'match',
        matchId: 'match-1',
        status: 'done',
        courtNumber: 1,
        orderInCourt: 1,
        finishedAt: '2026-10-09T01:00:00+00:00',
        maxGameCount: 1,
        ending: 'normal',
        ...MINE,
      });

      const card = screen.getByTestId('court-card-1');
      expect(within(card).getByText('呼出中')).toBeInTheDocument();
      expect(within(card).getByTestId('court-status')).not.toHaveTextContent('試合中');
    });

    test('読み直された一覧が渡されたら、置き換わる。送れていない点は残る', async () => {
      vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
      const view = renderPage({ canInput: true });
      const card = screen.getByTestId('court-card-1');
      fireEvent.click(
        within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
      );

      // 読み直した一覧は、押す前の点（20 対 19）。別のコートの点は進んでいる
      const reloaded = boardFromCourts(buildCourts()).map((match) =>
        match.matchId === 'match-2'
          ? { ...match, scores: [{ gameNumber: 1, sideAScore: 25, sideBScore: 11 }] }
          : match
      );
      view.rerender(
        <CourtsPage
          board={reloaded}
          stageLabel="予選リーグ"
          completedMatches={2}
          totalMatches={48}
          canInput
          emptyReason={null}
          truncated={false}
          myParticipantId="p-me"
          scorerLabels={{ 'p-me': '愛知南のたろう', 'p-jiro': '愛知北のじろう' }}
        />
      );

      // 読み直した一覧に置き換わる（別のコートの点が進んでいる）
      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-2')).getByText('25')).toBeInTheDocument()
      );
      // 送れていない自分の点（21 対 19）は、読み直した数字（20 対 19）より優先して残る
      expect(within(card).getByText('21')).toBeInTheDocument();
      expect(within(card).queryByText('20')).not.toBeInTheDocument();
    });
  });

  /**
   * 読み直しの最中に届いた変化と、自分が送った点の戻り（知らせの届く順番）。
   * 仕様: docs/specs/2026-10-09-courts-live-and-finish.md の「作りの結果」。
   */
  describe('読み直しと、届く順番', () => {
    function deliver(change: LiveChange) {
      act(() => liveMock.handlers!.onChange(change));
    }

    function rerenderWith(view: ReturnType<typeof renderPage>, board: CourtMatch[]) {
      view.rerender(
        <CourtsPage
          board={board}
          stageLabel="予選リーグ"
          completedMatches={2}
          totalMatches={48}
          canInput
          emptyReason={null}
          truncated={false}
          myParticipantId="p-me"
          scorerLabels={{ 'p-me': '愛知南のたろう', 'p-jiro': '愛知北のじろう' }}
        />
      );
    }

    const MATCH_1_DONE: LiveChange = {
      kind: 'match',
      matchId: 'match-1',
      status: 'done',
      courtNumber: 1,
      orderInCourt: 1,
      finishedAt: '2026-10-09T01:00:00+00:00',
      maxGameCount: 1,
      ending: 'normal',
      ...MINE,
    };

    test('読み直しの間に届いた試合の終了は、読み直した一覧（それより前に読んだもの）で消されない', async () => {
      const view = renderPage({ canInput: false });
      act(() => liveMock.handlers!.onConnected());
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });

      // 読み直しの返事が来る前に、コート 1 の試合が終わった知らせが届く
      deliver(MATCH_1_DONE);
      expect(within(screen.getByTestId('court-card-1')).getByText('呼出中')).toBeInTheDocument();

      // 届いた一覧は、終わる前に読んだもの（コート 1 はまだ進行中）
      rerenderWith(view, boardFromCourts(buildCourts()));

      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).queryByText('LIVE')).toBeNull()
      );
      expect(within(screen.getByTestId('court-card-1')).getByText('呼出中')).toBeInTheDocument();
    });

    test('読み直していないときに届いた変化は、あとの読み直しで当て直さない（読み直した一覧のほうが新しい）', async () => {
      const view = renderPage({ canInput: false });
      deliver({
        kind: 'score',
        matchId: 'match-2',
        gameNumber: 1,
        sideAScore: 15,
        sideBScore: 11,
        savedAt: null,
      });

      act(() => liveMock.handlers!.onConnected());
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
      // 読み直した一覧では、さらに点が進んでいる
      rerenderWith(
        view,
        boardFromCourts(buildCourts()).map((match) =>
          match.matchId === 'match-2'
            ? { ...match, scores: [{ gameNumber: 1, sideAScore: 16, sideBScore: 11 }] }
            : match
        )
      );

      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-2')).getByText('16')).toBeInTheDocument()
      );
    });

    test('送れた直後に、自分の 1 つ前の点の知らせが遅れて届いても、数字は戻らない', async () => {
      renderPage({ canInput: true });
      const card = screen.getByTestId('court-card-1');
      const plus = within(card).getByRole('button', {
        name: '佐々木・井上の第1ゲームの得点を1増やす',
      });

      fireEvent.click(plus); // 21 を送る
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
      fireEvent.click(plus); // 22 を送る
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
      await act(async () => {}); // 22 の返事（保存できた）を受け取る

      // 21 の知らせが、22 の返事より遅れて届く
      deliver({
        kind: 'score',
        matchId: 'match-1',
        gameNumber: 1,
        sideAScore: 21,
        sideBScore: 19,
        savedAt: null,
      });
      expect(within(card).getByText('22')).toBeInTheDocument();

      // そこで押しても、22 の次（23）を送る（21 の次の 22 をもう一度送らない）
      fireEvent.click(plus);
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
      expect(JSON.parse(vi.mocked(fetch).mock.calls[2][1]?.body as string)).toMatchObject({
        sideAScore: 23,
      });
    });

    test('自分の点が戻ってきたあとに届いた他の人の点は、そのまま映る', async () => {
      renderPage({ canInput: true });
      const card = screen.getByTestId('court-card-1');
      fireEvent.click(
        within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
      );
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
      await act(async () => {});

      deliver({
        kind: 'score',
        matchId: 'match-1',
        gameNumber: 1,
        sideAScore: 21,
        sideBScore: 19,
        savedAt: null,
      });
      deliver({
        kind: 'score',
        matchId: 'match-1',
        gameNumber: 1,
        sideAScore: 21,
        sideBScore: 20,
        savedAt: null,
      });

      expect(within(card).getAllByText('20')).toHaveLength(1);
      expect(within(card).getByText('21')).toBeInTheDocument();
    });

    test('自分の終了が読み直しの最中に受け付けられても、読み直した一覧で進行中に戻らない', async () => {
      const view = renderPage({ canInput: true });
      act(() => liveMock.handlers!.onConnected());
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });

      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(screen.getByTestId('previous-match-1')).toBeInTheDocument());

      // 届いた一覧は、終了する前に読んだもの
      rerenderWith(view, boardFromCourts(buildCourts()));

      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).queryByText('LIVE')).toBeNull()
      );
      expect(screen.getByTestId('previous-match-1')).toBeInTheDocument();
    });
  });

  describe('自動更新が途切れたとき', () => {
    test('つながっている間と、開いた直後は案内を出さない', () => {
      renderPage();
      expect(screen.queryByText(/自動更新が止まっています/)).not.toBeInTheDocument();

      act(() => liveMock.setConnection!('live'));
      expect(screen.queryByText(/自動更新が止まっています/)).not.toBeInTheDocument();
    });

    test('途切れたら「自動更新が止まっています」が出て、つながると消える', () => {
      renderPage();

      act(() => liveMock.setConnection!('down'));
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent(
        '自動更新が止まっています'
      );

      act(() => liveMock.setConnection!('live'));
      expect(screen.queryByText(/自動更新が止まっています/)).not.toBeInTheDocument();
    });

    test('観戦者にも案内が出る', () => {
      renderPage({ canInput: false });

      act(() => liveMock.setConnection!('down'));

      expect(screen.getByText(/自動更新が止まっています/)).toBeInTheDocument();
    });

    test('つながったら（開いて最初も、つながり直しも）、1 回だけ読み直す', async () => {
      renderPage();

      act(() => liveMock.handlers!.onConnected());

      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * 1 つ前の試合と「訂正」。次の試合が進行中でも直せる。
   * 仕様: docs/specs/2026-10-09-courts-live-and-finish.md の決めたこと 1・受け入れ基準 9〜13。
   */
  describe('1つ前と直す', () => {
    const FINISHED_AT = '2026-10-09T01:00:00+00:00';

    function previousMatch(overrides: Partial<CourtMatch> = {}): CourtMatch {
      return {
        matchId: 'match-prev',
        status: 'done',
        courtNumber: 1,
        orderInCourt: 1,
        finishedAt: FINISHED_AT,
        scorerParticipantId: null,
        scorerClaimedAt: null,
        scoreSavedAtByGame: {},
        ending: 'normal',
        reopened: false,
        classLabel: { name: '3部', colorNumber: 3 },
        roundLabel: '予選 0回戦',
        teamA: team({ teamNumber: 3, players: ['山本', '清水'] }),
        teamB: team({ teamNumber: 4, players: ['松田', '井上'] }),
        isMine: false,
        maxGameCount: 1,
        scores: [{ gameNumber: 1, sideAScore: 21, sideBScore: 19 }],
        ...overrides,
      };
    }

    /** コート 1: 今の試合（match-1、20 対 19）と、1 つ前（match-prev、21 対 19）。 */
    function boardWithPrevious(): CourtMatch[] {
      return [...boardFromCourts(buildCourts()), previousMatch()];
    }

    function ok(): Promise<Response> {
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    }

    function calls() {
      return vi.mocked(fetch).mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);
    }

    function reopenOnCourt1() {
      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '訂正' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    }

    test('終了したコートに、担当（自分）には「1つ前」の試合と「訂正」が出る', () => {
      renderPage({ board: boardWithPrevious() });

      const row = screen.getByTestId('previous-match-1');
      expect(within(row).getByText('1つ前の試合')).toBeInTheDocument();
      expect(row).toHaveTextContent('山本・清水 21-19 松田・井上');
      expect(within(row).getByRole('button', { name: '訂正' })).toBeInTheDocument();
    });

    test('観戦者には「訂正」も「試合終了」も出ない。1つ前の行も出ない', () => {
      renderPage({ board: boardWithPrevious(), canInput: false });

      expect(screen.queryByTestId('previous-match-1')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '訂正' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
    });

    test('「訂正」→ OK で終了の取り消しを送り、その試合が直し中の枠付きで出る。1つ前は無くなる', async () => {
      vi.mocked(fetch).mockImplementation(ok);
      renderPage({ board: boardWithPrevious() });

      reopenOnCourt1();

      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByText('直し中')).toBeInTheDocument()
      );
      expect(calls()).toEqual(['DELETE /api/matches/match-prev/result']);
      const panel = screen.getByTestId('fixing-match-1');
      expect(within(panel).getByText('山本', { exact: false })).toBeInTheDocument();
      expect(within(panel).getByText('21')).toBeInTheDocument();
      expect(screen.queryByTestId('previous-match-1')).not.toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
    });

    test('「訂正」を押した人が、その試合の担当になる。直し中の枠で ＋ − と「もう一度終了する」が出る（⑩）', async () => {
      vi.mocked(fetch).mockImplementation(ok);
      // 1 つ前の試合の担当は別の人（直すのは誰でも押せる）
      renderPage({
        board: [
          ...boardFromCourts(buildCourts()),
          previousMatch({ scorerParticipantId: 'p-jiro', scorerClaimedAt: FINISHED_AT }),
        ],
      });

      reopenOnCourt1();

      const panel = await waitFor(() => screen.getByTestId('fixing-match-1'));
      expect(within(panel).queryByText('入力担当がまだいません')).not.toBeInTheDocument();
      expect(within(panel).getByRole('button', { name: 'もう一度終了する' })).toBeInTheDocument();
      expect(within(panel).getByRole('button', { name: '担当をやめる' })).toBeInTheDocument();
      expect(
        within(panel).getByRole('button', { name: '山本・清水の第1ゲームの得点を1増やす' })
      ).toBeInTheDocument();
    });

    test('確認で「戻る」なら、取り消しは送らない', () => {
      vi.mocked(fetch).mockImplementation(ok);
      renderPage({ board: boardWithPrevious() });

      fireEvent.click(
        within(screen.getByTestId('court-card-1')).getByRole('button', { name: '訂正' })
      );
      fireEvent.click(screen.getByRole('button', { name: '戻る' }));

      expect(calls()).toEqual([]);
      expect(screen.getByTestId('previous-match-1')).toBeInTheDocument();
    });

    test('取り消しを送っている間は「取り消しています」が出る', () => {
      vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
      renderPage({ board: boardWithPrevious() });

      reopenOnCourt1();

      expect(within(screen.getByTestId('previous-match-1')).getByRole('status')).toHaveTextContent(
        '取り消しています'
      );
    });

    test('つながらないときは、日本語の理由が出て、1つ前のまま。もう一度押せる', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      renderPage({ board: boardWithPrevious() });

      reopenOnCourt1();

      const row = screen.getByTestId('previous-match-1');
      await waitFor(() =>
        expect(within(row).getByRole('status')).toHaveTextContent('取り消せませんでした')
      );
      expect(within(row).getByRole('button', { name: '訂正' })).toBeEnabled();
      expect(screen.queryByTestId('fixing-match-1')).not.toBeInTheDocument();
    });

    test('取り消せなかったあとで、別の人が直してもう一度終了したら、古い「取り消せませんでした」は消える', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('network down'));
      renderPage({ board: boardWithPrevious() });
      reopenOnCourt1();
      const row = () => screen.getByTestId('previous-match-1');
      await waitFor(() =>
        expect(within(row()).getByRole('status')).toHaveTextContent('取り消せませんでした')
      );

      const reopenedByOther: LiveChange = {
        kind: 'match',
        matchId: 'match-prev',
        status: 'live',
        courtNumber: 1,
        orderInCourt: 1,
        finishedAt: null,
        maxGameCount: 1,
        ending: 'normal',
        ...MINE,
      };
      act(() => liveMock.handlers!.onChange(reopenedByOther));
      act(() =>
        liveMock.handlers!.onChange({
          ...reopenedByOther,
          status: 'done',
          finishedAt: '2026-10-09T02:00:00+00:00',
        })
      );

      expect(within(row()).queryByText(/取り消せませんでした/)).not.toBeInTheDocument();
    });

    test('入口に断られたときは、入口が返した理由が出る', async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ error: 'その試合は見つかりませんでした。' }), { status: 404 })
      );
      renderPage({ board: boardWithPrevious() });

      reopenOnCourt1();

      await waitFor(() =>
        expect(
          within(screen.getByTestId('previous-match-1')).getByRole('status')
        ).toHaveTextContent('その試合は見つかりませんでした。')
      );
    });

    test('直して「もう一度終了する」→ OK で、終了を送り、また1つ前に戻る', async () => {
      vi.mocked(fetch).mockImplementation(ok);
      renderPage({ board: boardWithPrevious() });
      reopenOnCourt1();
      await waitFor(() => expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument());

      // 点を直す（A を 1 増やす）
      fireEvent.click(
        within(screen.getByTestId('fixing-match-1')).getByRole('button', {
          name: '山本・清水の第1ゲームの得点を1増やす',
        })
      );
      fireEvent.click(screen.getByRole('button', { name: 'もう一度終了する' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));

      await waitFor(() => expect(screen.getByTestId('previous-match-1')).toBeInTheDocument());
      expect(screen.queryByTestId('fixing-match-1')).not.toBeInTheDocument();
      // 点（22 対 19）を送ってから終了が送られる
      expect(calls()).toEqual([
        'DELETE /api/matches/match-prev/result',
        'POST /api/matches/match-prev/scores',
        'POST /api/matches/match-prev/result',
      ]);
      expect(screen.getByTestId('previous-match-1')).toHaveTextContent(
        '山本・清水 22-19 松田・井上'
      );
    });

    test('次の試合が進行中でも直せて、その間も今の試合に点を入れられる', async () => {
      vi.mocked(fetch).mockImplementation(ok);
      renderPage({ board: boardWithPrevious() });
      reopenOnCourt1();
      await waitFor(() => expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument());
      const card = screen.getByTestId('court-card-1');

      // 今の試合（佐々木・井上 20 対 19）は LIVE のまま、点を入れられる
      expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      fireEvent.click(
        within(card).getByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' })
      );
      // 今の試合の A の点が 20 から 21 になった（直し中の試合の 21 と並んで 2 つ見える）
      expect(within(card).getAllByText('21')).toHaveLength(2);
      await waitFor(() => expect(calls()).toContain('POST /api/matches/match-1/scores'));
      // 今の試合と直し中の試合に、別々の試合として保存される
      expect(JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body))).toEqual({
        gameNumber: 1,
        sideAScore: 21,
        sideBScore: 19,
      });
    });

    test('他の人が終了を取り消したのが届くと、観戦者の画面にも直し中が出る', () => {
      renderPage({ board: boardWithPrevious(), canInput: false });

      act(() =>
        liveMock.handlers!.onChange({
          kind: 'match',
          matchId: 'match-prev',
          status: 'live',
          courtNumber: 1,
          orderInCourt: 1,
          finishedAt: null,
          maxGameCount: 1,
          ending: 'normal',
          ...MINE,
        })
      );

      expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument();
      expect(screen.queryByTestId('previous-match-1')).not.toBeInTheDocument();
      expect(
        within(screen.getByTestId('fixing-match-1')).queryByRole('button')
      ).not.toBeInTheDocument();
    });

    test('他の人が終了したのが届くと、そのコートの1つ前が入れ替わる', () => {
      renderPage({ board: boardWithPrevious() });

      act(() =>
        liveMock.handlers!.onChange({
          kind: 'match',
          matchId: 'match-1',
          status: 'done',
          courtNumber: 1,
          orderInCourt: 2,
          finishedAt: '2026-10-09T02:00:00+00:00',
          maxGameCount: 1,
          ending: 'normal',
          ...MINE,
        })
      );

      const row = screen.getByTestId('previous-match-1');
      expect(row).toHaveTextContent('20-19');
    });

    test('直している最中に別の人が同じ試合を終了したら、送れていない点の理由を1つ前に残す', async () => {
      vi.mocked(fetch).mockImplementation((input) =>
        String(input).endsWith('/scores')
          ? Promise.resolve(
              new Response(JSON.stringify({ error: '終了した試合です。' }), { status: 409 })
            )
          : ok()
      );
      renderPage({ board: boardWithPrevious() });
      reopenOnCourt1();
      await waitFor(() => expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument());
      fireEvent.click(
        within(screen.getByTestId('fixing-match-1')).getByRole('button', {
          name: '山本・清水の第1ゲームの得点を1増やす',
        })
      );
      await waitFor(() =>
        expect(within(screen.getByTestId('fixing-match-1')).getByRole('status')).toHaveTextContent(
          '終了した試合です。'
        )
      );

      // 自分の取り消しの知らせが戻り（知らせは書いた順に届く）、そのあと別の人が同じ試合を終了した
      act(() =>
        liveMock.handlers!.onChange({
          kind: 'match',
          matchId: 'match-prev',
          status: 'live',
          courtNumber: 1,
          orderInCourt: 1,
          finishedAt: null,
          maxGameCount: 1,
          ending: 'normal',
          ...MINE,
        })
      );
      act(() =>
        liveMock.handlers!.onChange({
          kind: 'match',
          matchId: 'match-prev',
          status: 'done',
          courtNumber: 1,
          orderInCourt: 1,
          finishedAt: '2026-10-09T03:00:00+00:00',
          maxGameCount: 1,
          ending: 'normal',
          ...MINE,
        })
      );

      const row = screen.getByTestId('previous-match-1');
      expect(within(row).getByRole('status')).toHaveTextContent('終了した試合です。');
    });

    test('読み直しが入っても、直している試合は直し中のまま', async () => {
      vi.mocked(fetch).mockImplementation(ok);
      const view = renderPage({ board: boardWithPrevious() });
      reopenOnCourt1();
      await waitFor(() => expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument());

      // 読み直したサーバーの様子: 直している試合は、ただの進行中（印は残らない）
      const reloaded = boardWithPrevious().map((match) =>
        match.matchId === 'match-prev'
          ? { ...match, status: 'live' as const, finishedAt: null }
          : match
      );
      view.rerender(
        <CourtsPage
          board={reloaded}
          stageLabel="予選リーグ"
          completedMatches={2}
          totalMatches={48}
          canInput
          emptyReason={null}
          truncated={false}
          myParticipantId="p-me"
          scorerLabels={{ 'p-me': '愛知南のたろう', 'p-jiro': '愛知北のじろう' }}
        />
      );

      await waitFor(() =>
        expect(within(screen.getByTestId('court-card-1')).getByText('直し中')).toBeInTheDocument()
      );
    });

    test('全部終わったあと、その試合に出た選手には、最後に終わったコートに1つ前が残り、「全部終わりました」も出る', () => {
      renderPage({
        board: [previousMatch({ isMine: true })],
        emptyReason: 'all-finished',
      });

      expect(screen.getByText('全部終わりました')).toBeInTheDocument();
      expect(screen.getByTestId('previous-match-1')).toBeInTheDocument();
      expect(screen.queryByText('このコートの試合は終わりました')).not.toBeInTheDocument();
    });

    test('その試合で入力担当だった人（試合には出ていない）には、終了のあとも［訂正］が出る。担当だった記録が別の人なら出ない', () => {
      const { unmount } = renderPage({
        board: [previousMatch({ scorerParticipantId: 'p-me' })],
        emptyReason: 'all-finished',
      });
      expect(screen.getByRole('button', { name: '訂正' })).toBeInTheDocument();
      unmount();

      renderPage({
        board: [previousMatch({ scorerParticipantId: 'p-jiro' })],
        emptyReason: 'all-finished',
      });
      expect(screen.queryByRole('button', { name: '訂正' })).not.toBeInTheDocument();
    });

    test('全部終わったあと、1つ前を出せない人（出ていない選手・観戦者）には「このコートの試合は終わりました」が出る', () => {
      renderPage({ board: [previousMatch()], emptyReason: 'all-finished' });

      expect(screen.getByText('全部終わりました')).toBeInTheDocument();
      expect(screen.getByText('このコートの試合は終わりました')).toBeInTheDocument();
      expect(screen.queryByTestId('previous-match-1')).not.toBeInTheDocument();
    });

    test('1つ前を直し始めたら、「全部終わりました」は消える', async () => {
      vi.mocked(fetch).mockImplementation(ok);
      renderPage({ board: [previousMatch({ isMine: true })], emptyReason: 'all-finished' });

      fireEvent.click(screen.getByRole('button', { name: '訂正' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));

      await waitFor(() => expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument());
      expect(screen.queryByText('全部終わりました')).not.toBeInTheDocument();
    });
  });

  // 自分が送った終了・取り消しの知らせは、返事より遅れて届くことがある（弱い電波）。
  // 終了 → 直す、と進んだあとで最初の「終了」の知らせが届くと、画面が一瞬「1 つ前」に戻り、
  // 開いていた確認画面が閉じていた（docs/specs/2026-10-14-courts-stale-result.md）。
  describe('遅れて届いた古い知らせ・開いている間に終わった試合', () => {
    const FINISHED_AT = '2026-10-14T01:00:00+00:00';

    function matchChange(overrides: Partial<Extract<LiveChange, { kind: 'match' }>> = {}) {
      const change: LiveChange = {
        kind: 'match',
        matchId: 'match-1',
        status: 'done',
        courtNumber: 1,
        orderInCourt: 1,
        finishedAt: FINISHED_AT,
        maxGameCount: 1,
        ending: 'normal',
        ...MINE,
        ...overrides,
      };
      return change;
    }

    const doneEcho = () => matchChange();
    const liveEcho = () => matchChange({ status: 'live', finishedAt: null });

    /** コート 1 の今の試合を終了し、すぐ「訂正」で取り消して、「直し中」まで進める。 */
    async function finishThenReopenOnCourt1() {
      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(screen.getByTestId('previous-match-1')).toBeInTheDocument());

      fireEvent.click(
        within(screen.getByTestId('previous-match-1')).getByRole('button', { name: '訂正' })
      );
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument());
    }

    test('直し中の確認画面を開いている間に、古い「終了」の知らせが遅れて届いても、確認画面は閉じず、選んだ棄権も残る', async () => {
      renderPage();
      await finishThenReopenOnCourt1();
      fireEvent.click(screen.getByRole('button', { name: 'もう一度終了する' }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: '田中・木村が棄権' }));

      act(() => liveMock.handlers!.onChange(doneEcho()));

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(
        within(screen.getByRole('dialog')).getByRole('button', { name: '田中・木村が棄権' })
      ).toHaveAttribute('aria-pressed', 'true');
    });

    test('古い「終了」の知らせが届いても、画面は一瞬も「1つ前」に戻らない', async () => {
      renderPage();
      await finishThenReopenOnCourt1();

      act(() => liveMock.handlers!.onChange(doneEcho()));

      expect(screen.queryByTestId('previous-match-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument();
    });

    test('自分の送った状態（直し中）が戻ってきたあとは、ほかの人の変化が普通に当たる', async () => {
      renderPage();
      await finishThenReopenOnCourt1();
      act(() => liveMock.handlers!.onChange(doneEcho()));
      act(() => liveMock.handlers!.onChange(liveEcho()));
      expect(screen.getByTestId('fixing-match-1')).toBeInTheDocument();

      // ほかの人が、直し終わって終了した
      act(() =>
        liveMock.handlers!.onChange(matchChange({ finishedAt: '2026-10-14T02:00:00+00:00' }))
      );

      expect(screen.getByTestId('previous-match-1')).toBeInTheDocument();
      expect(screen.queryByTestId('fixing-match-1')).not.toBeInTheDocument();
    });

    test('自分の状態が戻らないまま待ちが終わり、その間に当てなかった知らせがあったら、1 回読み直す', async () => {
      renderPage();
      await finishThenReopenOnCourt1();
      // 「もう一度終了する」を送っている最中（返事がまだ来ない）
      let respond!: (response: Response) => void;
      vi.mocked(fetch).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            respond = resolve;
          })
      );
      fireEvent.click(screen.getByRole('button', { name: 'もう一度終了する' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3));
      // 届いた「終了」「取り消し」の知らせ（自分の前の状態の戻り。書かれた順に届く）と、自分のどの状態とも
      // 違う知らせ。どれも当てない。最後のは、ほかの人の変化だったかもしれない
      act(() => liveMock.handlers!.onChange(doneEcho()));
      act(() => liveMock.handlers!.onChange(liveEcho()));
      act(() => liveMock.handlers!.onChange(matchChange({ status: 'waiting', finishedAt: null })));
      expect(refresh).not.toHaveBeenCalled();

      // 終了は断られた（自分の終了の知らせはもう来ない）
      await act(async () =>
        respond(new Response(JSON.stringify({ error: '終了できません。' }), { status: 400 }))
      );

      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
    });

    test('つながり直したあとは、自分の終了・取り消しの戻りを待たずに、届いた変化を当てる', async () => {
      renderPage();
      await finishThenReopenOnCourt1();

      act(() => liveMock.handlers!.onConnected());
      act(() => liveMock.handlers!.onChange(doneEcho()));

      expect(screen.getByTestId('previous-match-1')).toBeInTheDocument();
    });

    test('今の試合の確認画面を開いている間に、ほかの人がその試合を終了したら、確認画面は閉じる。OK を押す先は無い', () => {
      renderPage();
      const card = screen.getByTestId('court-card-1');
      fireEvent.click(within(card).getByRole('button', { name: '試合終了' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      act(() => liveMock.handlers!.onChange(doneEcho()));

      // 次の試合（川口・浜田 vs 小林・西村）の中身で開いたままにならない
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('previous-match-1')).toBeInTheDocument();
      expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    });
  });

  /**
   * 試合の入力担当（docs/specs/2026-10-14-match-scorer.md）。
   * 5 分・引き継ぎの決まりは `src/domain/scorer.ts` と `scorer-view.ts` が確かめている。
   * ここは、画面がそれを使って「入力を担当する」「入力を引き継ぐ」を出し、押したら入口に送り、
   * 他の人の担当の変化がその場で映るところ。
   */
  describe('入力の担当', () => {
    const minutesAgoIso = (minutes: number) =>
      new Date(Date.now() - minutes * 60_000).toISOString();

    /** 試合ごとに担当を差し替えた一覧。ことわりが無い試合は自分（p-me）のまま。 */
    function boardWithScorers(
      scorers: Record<string, { id: string | null; minutesAgo?: number }>
    ): CourtMatch[] {
      return boardFromCourts(buildCourts()).map((match) => {
        const scorer = scorers[match.matchId];
        if (!scorer) return match;
        return {
          ...match,
          scorerParticipantId: scorer.id,
          scorerClaimedAt: scorer.id === null ? null : minutesAgoIso(scorer.minutesAgo ?? 0),
        };
      });
    }

    const calls = () =>
      vi.mocked(fetch).mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);

    function deliver(change: LiveChange) {
      act(() => liveMock.handlers!.onChange(change));
    }

    function scorerChange(
      matchId: string,
      scorerParticipantId: string | null,
      minutesAgo = 0
    ): LiveChange {
      return {
        kind: 'match',
        matchId,
        status: 'live',
        courtNumber: 1,
        orderInCourt: 1,
        finishedAt: null,
        maxGameCount: 1,
        ending: 'normal',
        scorerParticipantId,
        scorerClaimedAt: scorerParticipantId ? minutesAgoIso(minutesAgo) : null,
      };
    }

    const plusOf = (card: HTMLElement) =>
      within(card).queryByRole('button', { name: '佐々木・井上の第1ゲームの得点を1増やす' });

    describe('取る', () => {
      test('担当がいない進行中の試合に「入力担当がまだいません」と「入力を担当する」が出る。＋ − と終了は出ない', () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: '入力を担当する' })).toBeInTheDocument();
        expect(plusOf(card)).not.toBeInTheDocument();
        expect(within(card).queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
      });

      test('担当は試合に付く。ほかの試合（自分が担当）は ＋ − が出たまま', () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });

        expect(
          within(screen.getByTestId('court-card-2')).getByRole('button', {
            name: '山田・中川の第1ゲームの得点を1増やす',
          })
        ).toBeInTheDocument();
      });

      test('「入力を担当する」を押すと担当を取る入口に送られ、押した人に ＋ − と「試合終了」が出る', async () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));

        expect(plusOf(card)).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: '試合終了' })).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: '担当をやめる' })).toBeInTheDocument();
        expect(
          within(card).queryByRole('button', { name: '入力を担当する' })
        ).not.toBeInTheDocument();
        await waitFor(() => expect(calls()).toEqual(['POST /api/matches/match-1/scorer']));
        // 引き継ぐと言っていないので、本文は無い
        expect(vi.mocked(fetch).mock.calls[0][1]?.body).toBeUndefined();
      });

      test('取る操作が受け付けられたあと、知らせを待たなくても ＋ − は出たまま（購読が止まっていても）', async () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));
        await waitFor(() => expect(calls()).toHaveLength(1));
        await act(async () => {});

        expect(plusOf(card)).toBeInTheDocument();
        expect(within(card).queryByText('入力担当がまだいません')).not.toBeInTheDocument();
      });

      test('取る操作が電波で失敗しても ＋ − は押せて、点は送られる。取る操作は裏で送り直す', async () => {
        vi.mocked(fetch).mockImplementation(async (input) => {
          if (String(input).endsWith('/scorer')) throw new Error('network down');
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        });
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));
        await waitFor(() =>
          expect(within(card).getByRole('status')).toHaveTextContent(
            '入力の担当を取れていません・送り直しています'
          )
        );
        fireEvent.click(plusOf(card)!);

        await waitFor(() => expect(calls()).toContain('POST /api/matches/match-1/scores'));
        expect(within(card).getByText('21')).toBeInTheDocument();
      });

      test('呼出中の試合でも先に「入力を担当する」を押す。1 度押せば ＋ が出て、最初の 1 点が送られる', async () => {
        renderPage({ board: boardWithScorers({ 'match-7-next': { id: null } }) });
        const card = screen.getByTestId('court-card-7');
        expect(within(card).getByText('呼出中')).toBeInTheDocument();
        expect(
          within(card).queryByRole('button', { name: /得点を1増やす/ })
        ).not.toBeInTheDocument();

        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));
        fireEvent.click(
          within(card).getByRole('button', { name: '斉藤・坂本の第1ゲームの得点を1増やす' })
        );

        await waitFor(() =>
          expect(calls()).toEqual([
            'POST /api/matches/match-7-next/scorer',
            'POST /api/matches/match-7-next/scores',
          ])
        );
        expect(within(card).getByTestId('court-status')).toHaveTextContent('試合中');
      });

      test('取る操作が「ほかの人が入力中」と断られたら、読み直して担当の表示を最新にする', async () => {
        vi.mocked(fetch).mockImplementation(
          async () =>
            new Response(
              JSON.stringify({
                error: '愛知北のじろうさんが入力しています。',
                code: 'scorer-active',
              }),
              { status: 409 }
            )
        );
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));

        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
        // 読み直しで本物の担当が届くまでは、押す前の見た目に戻る（＋ は出ない）
        expect(plusOf(card)).not.toBeInTheDocument();
        expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
      });
    });

    describe('ほかの人が担当中', () => {
      test('「愛知北のじろうさん／が入力しています」（チーム名つき）と「入力を引き継ぐ」が出る。＋ − と終了は出ない', () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 1 } }) });
        const card = screen.getByTestId('court-card-1');

        expect(within(card).getByText('愛知北のじろうさんが')).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: '入力を引き継ぐ' })).toBeInTheDocument();
        expect(plusOf(card)).not.toBeInTheDocument();
        expect(within(card).queryByRole('button', { name: '試合終了' })).not.toBeInTheDocument();
      });

      test('「入力を引き継ぐ」→ 確認 → OK で、引き継ぐと明示して送られ、自分に ＋ − が出る', async () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 1 } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を引き継ぐ' }));
        expect(
          screen.getByText('愛知北のじろうさんが入れています。引き継ぎますか？')
        ).toBeInTheDocument();
        expect(calls()).toEqual([]);
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));

        expect(plusOf(card)).toBeInTheDocument();
        await waitFor(() => expect(calls()).toEqual(['POST /api/matches/match-1/scorer']));
        expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({
          takeOver: true,
        });
      });

      test('確認で「戻る」なら、何も送らない', () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 1 } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を引き継ぐ' }));
        fireEvent.click(screen.getByRole('button', { name: '戻る' }));

        expect(calls()).toEqual([]);
        expect(plusOf(card)).not.toBeInTheDocument();
      });

      test('5 分たった担当は「入力担当がまだいません」になり、確認なしで取れる', async () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 6 } }) });
        const card = screen.getByTestId('court-card-1');

        expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(plusOf(card)).toBeInTheDocument();
        await waitFor(() => expect(calls()).toEqual(['POST /api/matches/match-1/scorer']));
      });

      test('点が入らないまま 5 分たつと、開いたままの画面でも「入力担当がまだいません」に切り替わる', () => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
        try {
          renderPage({
            board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 4.8 } }),
          });
          const card = screen.getByTestId('court-card-1');
          expect(within(card).getByText('愛知北のじろうさんが')).toBeInTheDocument();

          act(() => {
            vi.advanceTimersByTime(30_000);
          });

          expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
          expect(within(card).getByRole('button', { name: '入力を担当する' })).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      test('時計を進める（10 秒ごとに描き直す）のは、終わっていない試合にほかの人が入力中のときだけ', () => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
        try {
          // 終わった試合にも担当の欄は残る。それだけでは時計を進めない
          const [first, ...rest] = boardWithScorers({});
          const finishedByOther: CourtMatch = {
            ...first,
            matchId: 'match-finished',
            status: 'done',
            finishedAt: minutesAgoIso(1),
            scorerParticipantId: 'p-jiro',
            scorerClaimedAt: minutesAgoIso(1),
          };
          const view = renderPage({ board: [first, ...rest, finishedByOther] });
          expect(vi.getTimerCount()).toBe(0);
          view.unmount();

          // 5 分たって外れた担当も、次の知らせまで見た目は変わらないので進めない
          const expired = renderPage({
            board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 6 } }),
          });
          expect(vi.getTimerCount()).toBe(0);
          expired.unmount();

          renderPage({ board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 1 } }) });
          expect(vi.getTimerCount()).toBe(1);
        } finally {
          vi.useRealTimers();
        }
      });

      test('ほかの人の担当の点が届くと（担当の欄は変わらなくても）、そこから 5 分は外れない', () => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
        try {
          renderPage({
            board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 4.8 } }),
          });
          const card = screen.getByTestId('court-card-1');

          // 点を入れても matches は書かれない。届くのは点の行（保存時刻つき）だけ
          deliver({
            kind: 'score',
            matchId: 'match-1',
            gameNumber: 1,
            sideAScore: 13,
            sideBScore: 9,
            savedAt: new Date().toISOString(),
          });
          act(() => {
            vi.advanceTimersByTime(30_000);
          });
          expect(within(card).getByText('愛知北のじろうさんが')).toBeInTheDocument();

          act(() => {
            vi.advanceTimersByTime(5 * 60_000);
          });
          expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });
    });

    describe('担当の変化がその場で映る', () => {
      test('ほかの人が取ると、開き直さなくても「◯◯さん／が入力しています」に変わる（読み直さない）', async () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        deliver(scorerChange('match-1', 'p-jiro'));

        expect(within(card).getByText('愛知北のじろうさんが')).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: '入力を引き継ぐ' })).toBeInTheDocument();
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(refresh).not.toHaveBeenCalled();
      });

      test('ほかの人が担当をやめると「入力担当がまだいません」に変わる', () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 1 } }) });
        const card = screen.getByTestId('court-card-1');

        deliver(scorerChange('match-1', null));

        expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
      });

      test('引き継がれた前の担当の画面では ＋ − が消え、「入力を引き継ぐ」で取り戻せる', async () => {
        renderPage();
        const card = screen.getByTestId('court-card-1');
        expect(plusOf(card)).toBeInTheDocument();

        deliver(scorerChange('match-1', 'p-jiro'));
        expect(plusOf(card)).not.toBeInTheDocument();

        fireEvent.click(within(card).getByRole('button', { name: '入力を引き継ぐ' }));
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));

        expect(plusOf(card)).toBeInTheDocument();
        await waitFor(() => expect(calls()).toEqual(['POST /api/matches/match-1/scorer']));
      });

      test('名前の表に無い人が担当になったら、1 回読み直して名前を引く', async () => {
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });

        deliver(scorerChange('match-1', 'p-new-comer'));

        expect(
          within(screen.getByTestId('court-card-1')).getByText(/ほかの人さん/)
        ).toBeInTheDocument();
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
      });

      test('操作を送っている間は、届いた古い知らせで「入力を担当する」が元に戻らない', async () => {
        vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
        renderPage({ board: boardWithScorers({ 'match-1': { id: null } }) });
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '入力を担当する' }));
        deliver(scorerChange('match-1', null));

        expect(plusOf(card)).toBeInTheDocument();
      });
    });

    describe('担当をやめる', () => {
      test('「担当をやめる」を押すと入口に送られ、担当がいない表示になる', async () => {
        renderPage();
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(within(card).getByRole('button', { name: '担当をやめる' }));

        expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
        expect(plusOf(card)).not.toBeInTheDocument();
        await waitFor(() => expect(calls()).toEqual(['DELETE /api/matches/match-1/scorer']));
        await act(async () => {});
        // 受け付けられたあとも、担当がいない表示のまま
        expect(within(card).getByText('入力担当がまだいません')).toBeInTheDocument();
      });
    });

    describe('送った点が担当でないと断られたとき（⑧⑨）', () => {
      const refuse = () =>
        vi.mocked(fetch).mockImplementation(async (input) =>
          String(input).endsWith('/scores')
            ? new Response(
                JSON.stringify({
                  error: '愛知北のじろうさんが担当しています。',
                  code: 'not-scorer',
                }),
                { status: 409 }
              )
            : new Response(JSON.stringify({ ok: true }), { status: 200 })
        );

      test('そのコートのカードの中に、「◯◯さんが担当しています」と送れなかった点が出る', async () => {
        refuse();
        renderPage();
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(plusOf(card)!);

        await waitFor(() =>
          expect(within(card).getByRole('alert')).toHaveTextContent(
            '愛知北のじろうさんが担当しています。'
          )
        );
        expect(within(card).getByText('送れなかった点：第1ゲーム 21-19')).toBeInTheDocument();
      });

      test('断られたら読み直して、いまの担当の点に戻す。保存できませんの案内は出さない', async () => {
        refuse();
        renderPage();
        const card = screen.getByTestId('court-card-1');

        fireEvent.click(plusOf(card)!);

        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 2000 });
        expect(within(card).queryByText(/保存できていません/)).not.toBeInTheDocument();
      });

      test('「閉じる」で消える。ほかのコートには出ないし、触れる', async () => {
        refuse();
        renderPage();
        const card = screen.getByTestId('court-card-1');
        fireEvent.click(plusOf(card)!);
        await waitFor(() => expect(within(card).getByRole('alert')).toBeInTheDocument());

        // ほかのコートは触れる
        const other = screen.getByTestId('court-card-2');
        expect(within(other).queryByRole('alert')).not.toBeInTheDocument();
        expect(
          within(other).getByRole('button', { name: '山田・中川の第1ゲームの得点を1増やす' })
        ).toBeEnabled();

        fireEvent.click(within(card).getByRole('button', { name: '閉じる' }));

        expect(within(card).queryByRole('alert')).not.toBeInTheDocument();
        expect(within(card).queryByText(/送れなかった点/)).not.toBeInTheDocument();
      });
    });

    describe('観戦者', () => {
      test('担当がいなくても、何も出ない（「入力を担当する」も「入力担当がまだいません」も）', () => {
        renderPage({
          canInput: false,
          myParticipantId: null,
          board: boardWithScorers({ 'match-1': { id: null } }),
        });
        const card = screen.getByTestId('court-card-1');

        expect(within(card).queryByText('入力担当がまだいません')).not.toBeInTheDocument();
        expect(
          within(card).queryByRole('button', { name: '入力を担当する' })
        ).not.toBeInTheDocument();
      });

      test('ほかの人が担当でも、名前も「入力を引き継ぐ」も出ない。担当が変わっても何も出ない', () => {
        renderPage({
          canInput: false,
          myParticipantId: null,
          board: boardWithScorers({ 'match-1': { id: 'p-jiro', minutesAgo: 1 } }),
        });
        const card = screen.getByTestId('court-card-1');

        expect(within(card).queryByText(/じろう/)).not.toBeInTheDocument();
        expect(
          within(card).queryByRole('button', { name: '入力を引き継ぐ' })
        ).not.toBeInTheDocument();

        deliver(scorerChange('match-1', 'p-me'));
        expect(within(card).queryByText(/たろう/)).not.toBeInTheDocument();
      });
    });
  });
});

describe('CourtsPage（mock の画面）', () => {
  test('全部終わったときの「対戦表を見る」は /mock/bracket', () => {
    render(
      <AppHrefProvider prefix="/mock">
        <CourtsPage
          board={[]}
          stageLabel="団体戦"
          completedMatches={90}
          totalMatches={90}
          canInput={false}
          emptyReason="all-finished"
          truncated={false}
          myParticipantId={null}
          scorerLabels={{}}
        />
      </AppHrefProvider>
    );

    expect(screen.getByRole('link', { name: /対戦表/ })).toHaveAttribute('href', '/mock/bracket');
  });
});
