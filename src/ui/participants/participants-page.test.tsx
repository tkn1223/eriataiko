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
  rosterOrder: null,
  levelComment: null as string | null,
  enthusiasm: null as string | null,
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

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 3） */
describe('ParticipantsPage（自己紹介と、部が決まる前）', () => {
  const withIntro = (
    name: string,
    n: number,
    levelComment: string | null,
    enthusiasm: string | null,
    divisionId: string | null = null
  ) => ({ ...person(name, n, 't1', divisionId), levelComment, enthusiasm });

  const introView = buildParticipantsView({
    teams: [{ id: 't1', teamNumber: 1, name: 'あおぞら', sortOrder: 10 }],
    divisions: [{ id: 'd1', name: '1部', sortOrder: 10 }],
    participants: [
      withIntro('りょう', 1, '週 1 回\n経験 3 年', '<b>全力</b> https://example.com 🏸'),
      withIntro('かた', 2, null, '楽しみます'),
      withIntro('なし', 3, null, null),
    ],
  });
  const row = (name: string) => screen.getByRole('button', { name });
  const panelOf = (name: string) =>
    document.getElementById(row(name).getAttribute('aria-controls')!)!;

  test('名前を押すと「レベル感」と「意気込み」が開き、もう一度押すと閉じる', () => {
    render(<ParticipantsPage view={introView} />);

    expect(row('りょう')).toHaveAttribute('aria-expanded', 'false');
    expect(panelOf('りょう')).not.toBeVisible();

    fireEvent.click(row('りょう'));
    expect(row('りょう')).toHaveAttribute('aria-expanded', 'true');
    expect(panelOf('りょう')).toBeVisible();
    expect(panelOf('りょう')).toHaveTextContent('レベル感');
    expect(panelOf('りょう')).toHaveTextContent('意気込み');

    fireEvent.click(row('りょう'));
    expect(row('りょう')).toHaveAttribute('aria-expanded', 'false');
    expect(panelOf('りょう')).not.toBeVisible();
  });

  test('2 人を同時に開いておける', () => {
    render(<ParticipantsPage view={introView} />);
    fireEvent.click(row('りょう'));
    fireEvent.click(row('かた'));

    expect(panelOf('りょう')).toBeVisible();
    expect(panelOf('かた')).toBeVisible();
  });

  test('片方だけ書いた人は書いたほうだけ出る', () => {
    render(<ParticipantsPage view={introView} />);
    fireEvent.click(row('かた'));

    expect(panelOf('かた')).toHaveTextContent('意気込み楽しみます');
    expect(panelOf('かた')).not.toHaveTextContent('レベル感');
  });

  test('どちらも無い人は名前だけで、開く印が出ず押せない', () => {
    render(<ParticipantsPage view={introView} />);

    expect(screen.getByText('なし')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'なし' })).not.toBeInTheDocument();
    const item = screen.getByText('なし').closest('li')!;
    expect(item.querySelector('svg')).toBeNull();
    expect(row('りょう').querySelector('svg')).not.toBeNull();
  });

  test('記号や <b> は文字のまま出て、URL はリンクにならず、改行は残る', () => {
    render(<ParticipantsPage view={introView} />);
    fireEvent.click(row('りょう'));
    const panel = panelOf('りょう');

    expect(panel).toHaveTextContent('<b>全力</b> https://example.com 🏸');
    expect(panel.querySelector('b, a')).toBeNull();
    const level = [...panel.querySelectorAll('p')].find((p) => p.textContent?.includes('経験'))!;
    expect(level.textContent).toBe('週 1 回\n経験 3 年');
    expect(level.className).toContain('whitespace-pre-line');
  });

  test('自己紹介文にだけ当たる言葉で検索しても、その人は出ない', () => {
    render(<ParticipantsPage view={introView} />);
    search('楽しみ');

    expect(screen.getByRole('status')).toHaveTextContent('当てはまる人は見つかりませんでした');
    expect(names()).toEqual([]);
  });

  test('検索や絞り込みをしても、勝手に開いたり閉じたりしない', () => {
    render(<ParticipantsPage view={introView} />);
    fireEvent.click(row('りょう'));

    search('ぜんぜん違う');
    fireEvent.click(screen.getByRole('button', { name: 'すべて表示' }));
    expect(row('りょう')).toHaveAttribute('aria-expanded', 'true');
    expect(row('かた')).toHaveAttribute('aria-expanded', 'false');

    search('りょう');
    expect(row('りょう')).toHaveAttribute('aria-expanded', 'true');
    expect(marked()).toEqual(['りょう']);
  });

  test('誰にも部が付いていないと、部の札も部の絞り込みも出ず、チームごとに名前だけが並ぶ', () => {
    render(<ParticipantsPage view={introView} />);

    expect(screen.queryByRole('group', { name: '部で絞り込む' })).not.toBeInTheDocument();
    expect(screen.queryByText('部未定')).not.toBeInTheDocument();
    expect(screen.queryByText('1部')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'あおぞら' })).toBeInTheDocument();
  });

  test('1 人でも部が付いたら、部の札と部の絞り込みが出る（付いていない人は「部未定」）', () => {
    render(
      <ParticipantsPage
        view={buildParticipantsView({
          teams: [{ id: 't1', teamNumber: 1, name: 'あおぞら', sortOrder: 10 }],
          divisions: [{ id: 'd1', name: '1部', sortOrder: 10 }],
          participants: [person('あ', 1, 't1', 'd1'), person('い', 2, 't1', null)],
        })}
      />
    );

    expect(screen.getByRole('group', { name: '部で絞り込む' })).toBeInTheDocument();
    expect(screen.getByText('部未定')).toBeInTheDocument();
  });
});
