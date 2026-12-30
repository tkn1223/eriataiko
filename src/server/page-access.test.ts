import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/db/competition', () => ({ findCurrentCompetition: vi.fn() }));
vi.mock('@/server/session', () => ({ getSession: vi.fn() }));
vi.mock('@/server/admin-session', () => ({ isAdmin: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

import { findCurrentCompetition } from '@/db/competition';
import { isAdmin } from '@/server/admin-session';
import { checkPageAccess } from '@/server/page-access';
import { getSession } from '@/server/session';
import type { ReleaseState } from '@/domain/release';

const competition = (release: Partial<ReleaseState>) => ({
  id: 'c1',
  name: '大会',
  release: {
    participantsReleased: false,
    drawReleased: false,
    entryReleased: false,
    standingsReleased: false,
    ...release,
  },
});

beforeEach(() => {
  vi.mocked(findCurrentCompetition).mockReset().mockResolvedValue(competition({}));
  vi.mocked(getSession).mockReset().mockResolvedValue(null);
  vi.mocked(isAdmin).mockReset().mockResolvedValue(false);
});

describe('ページの確認', () => {
  test('公開前は closed を返し、参加者一覧が公開中かを添える', async () => {
    vi.mocked(findCurrentCompetition).mockResolvedValue(
      competition({ participantsReleased: true })
    );
    expect(await checkPageAccess('bracket')).toEqual({
      kind: 'closed',
      participantsReleased: true,
    });
  });

  test('当日の入場が公開中で未入場なら /enter へ送る', async () => {
    vi.mocked(findCurrentCompetition).mockResolvedValue(
      competition({ drawReleased: true, entryReleased: true })
    );
    await expect(checkPageAccess('courts')).rejects.toThrow('redirect:/enter');
  });

  test('管理者は公開前でも open', async () => {
    vi.mocked(isAdmin).mockResolvedValue(true);
    expect(await checkPageAccess('me')).toMatchObject({ kind: 'open', isAdmin: true });
  });

  test('公開の状態を読めなかったときは、管理者にも公開せず「つながらない」にする', async () => {
    vi.mocked(findCurrentCompetition).mockRejectedValue(new Error('down'));
    vi.mocked(isAdmin).mockResolvedValue(true);
    expect(await checkPageAccess('participants')).toEqual({
      kind: 'connection-error',
      message: 'down',
    });
  });

  test('大会が無いときは今までどおり（未入場は /enter、入場済みはページの案内へ）', async () => {
    vi.mocked(findCurrentCompetition).mockResolvedValue(null);
    await expect(checkPageAccess('courts')).rejects.toThrow('redirect:/enter');
    vi.mocked(getSession).mockResolvedValue({ role: 'viewer' });
    expect(await checkPageAccess('courts')).toMatchObject({ kind: 'open' });
  });
});
