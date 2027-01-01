import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MockBanner } from '@/ui/mock/mock-banner';
import { MockPersonPicker } from '@/ui/mock/mock-person-picker';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const entrant = (n: number, teamId: string) => ({
  participantId: `part-${n}`,
  playerId: `player-${n}`,
  playerNumber: 9000 + n,
  name: `選手${n}`,
  teamId,
  divisionId: null,
});
const teams = [
  { id: 't1', teamNumber: 1, name: '中日本A' },
  { id: 't2', teamNumber: 2, name: '中日本B' },
];

const fetchMock = vi.fn();
beforeEach(() => {
  refresh.mockClear();
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const renderPicker = (selected = '') =>
  render(
    <MockPersonPicker
      entrants={[entrant(1, 't1'), entrant(2, 't2')]}
      teams={teams}
      selected={selected}
    />
  );
const select = () => screen.getByRole('combobox', { name: 'いまの自分' });

describe('mock の帯と「いまの自分」欄', () => {
  test('帯に、試しの画面であることを出す', () => {
    render(<MockBanner />);
    expect(screen.getByText('これは試しの画面です（本番の結果ではありません）')).toBeVisible();
  });

  test('チームごとの名前と、観戦が選べる', () => {
    renderPicker();

    const group = within(select()).getByRole('group', { name: '中日本B' });
    expect(within(group).getByRole('option', { name: '選手2 #9002' })).toBeInTheDocument();
    expect(within(select()).getByRole('option', { name: /観戦/ })).toBeInTheDocument();
  });

  test('名前を選ぶと、試し用の入口に送って画面を読み直す', async () => {
    renderPicker();

    fireEvent.change(select(), { target: { value: 'player-2' } });

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/mock/session',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ as: 'player', playerId: 'player-2' }),
      })
    );
  });

  test('観戦を選ぶと、観戦者として送る', async () => {
    renderPicker('player-1');

    fireEvent.change(select(), { target: { value: 'viewer' } });

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ as: 'viewer' }));
  });

  test('断られたら、理由を日本語で出して読み直さない', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'その名前は見つかりませんでした。' }), { status: 404 })
    );
    renderPicker();

    fireEvent.change(select(), { target: { value: 'player-2' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('見つかりませんでした');
    expect(refresh).not.toHaveBeenCalled();
  });
});
