import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/db/competition', () => ({ findMockCompetition: vi.fn() }));
vi.mock('@/db/entry-options', () => ({ findEntryOptions: vi.fn() }));
vi.mock('@/server/session', () => ({ getSession: vi.fn() }));
// 本物の redirect と同じく、例外を投げて止める
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

import { findMockCompetition } from '@/db/competition';
import { findEntryOptions } from '@/db/entry-options';
import { loadMockViewer, requireMockViewer } from '@/server/mock-page';
import { getSession } from '@/server/session';

const entrant = {
  participantId: 'part-1',
  playerId: 'mock-player',
  playerNumber: 9001,
  name: 'あおき',
  teamId: null,
  divisionId: null,
};
const player = (playerId: string) => ({
  role: 'player' as const,
  playerId,
  playerName: 'あおき',
  playerNumber: 9001,
});

beforeEach(() => {
  vi.mocked(findMockCompetition).mockResolvedValue({ id: 'mock', name: '試し用の大会' });
  vi.mocked(findEntryOptions).mockResolvedValue({
    competitionName: '試し用の大会',
    entrants: [entrant],
    teams: [],
    divisions: [],
  });
});

describe('mock の画面を誰として見るか', () => {
  test('試し用の大会の参加者なら、その人として見る', async () => {
    vi.mocked(getSession).mockResolvedValue(player('mock-player'));

    const viewer = await loadMockViewer();

    expect(viewer.session).toEqual(player('mock-player'));
    expect(viewer.me).toEqual(entrant);
    expect(findEntryOptions).toHaveBeenCalledWith({ id: 'mock', name: '試し用の大会' });
  });

  test('本物の選手として入っている端末は、まだ誰も選んでいない扱いにする', async () => {
    vi.mocked(getSession).mockResolvedValue(player('real-player'));

    const viewer = await loadMockViewer();

    expect(viewer.session).toBeNull();
    expect(viewer.me).toBeNull();
  });

  test('観戦を選んだ端末は、観戦者として見る', async () => {
    vi.mocked(getSession).mockResolvedValue({ role: 'viewer' });

    const viewer = await loadMockViewer();

    expect(viewer.session).toEqual({ role: 'viewer' });
    expect(viewer.me).toBeNull();
  });

  test('試し用の大会が無いときは、名簿を読まない', async () => {
    vi.mocked(findMockCompetition).mockResolvedValue(null);
    vi.mocked(findEntryOptions).mockClear();

    const viewer = await loadMockViewer();

    expect(viewer.competition).toBeNull();
    expect(findEntryOptions).not.toHaveBeenCalled();
  });
});

describe('mock の画面を開くとき', () => {
  test.each([
    ['まだ誰も選んでいない', null],
    ['本物の選手として入っている', player('real-player')],
  ])('%s端末は、試し用の入場画面へ送る', async (_, session) => {
    vi.mocked(getSession).mockResolvedValue(session);

    await expect(requireMockViewer()).rejects.toThrow('redirect:/mock/enter');
  });

  test.each([
    ['試し用の選手', player('mock-player')],
    ['観戦者', { role: 'viewer' as const }],
  ])('%sは、そのまま開ける', async (_, session) => {
    vi.mocked(getSession).mockResolvedValue(session);

    expect((await requireMockViewer()).session).toEqual(session);
  });

  test('試し用の大会が無いときは送らない（外枠が案内を出す）', async () => {
    vi.mocked(findMockCompetition).mockResolvedValue(null);

    expect((await requireMockViewer()).competition).toBeNull();
  });
});
