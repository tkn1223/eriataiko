import { describe, expect, test, vi } from 'vitest';
import {
  loadParticipantsPage,
  type LoadParticipantsPageDeps,
} from '@/usecases/load-participants-page';

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1） */
function fakeDeps(overrides: Partial<LoadParticipantsPageDeps> = {}): LoadParticipantsPageDeps {
  return {
    findCurrentCompetition: vi.fn().mockResolvedValue({ id: 'competition-1' }),
    findParticipantsData: vi.fn().mockResolvedValue({ teams: [], divisions: [], participants: [] }),
    ...overrides,
  };
}

describe('loadParticipantsPage', () => {
  test('読めたら ready になり、いまの大会を読む', async () => {
    const deps = fakeDeps();

    const result = await loadParticipantsPage(deps);

    expect(result).toEqual({
      kind: 'ready',
      view: { total: 0, teams: [], divisions: [], groups: [] },
    });
    expect(deps.findParticipantsData).toHaveBeenCalledWith('competition-1');
  });

  test('いまの大会が無ければ not-found', async () => {
    const deps = fakeDeps({ findCurrentCompetition: vi.fn().mockResolvedValue(null) });

    expect(await loadParticipantsPage(deps)).toEqual({ kind: 'not-found' });
    expect(deps.findParticipantsData).not.toHaveBeenCalled();
  });

  test('つながらなければ connection-error になり、理由が入る', async () => {
    const deps = fakeDeps({
      findParticipantsData: vi.fn().mockRejectedValue(new Error('fetch failed')),
    });

    expect(await loadParticipantsPage(deps)).toEqual({
      kind: 'connection-error',
      message: 'fetch failed',
    });
  });
});
