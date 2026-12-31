import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { matchesDb } from '@/db/matches';
import {
  admin,
  deleteLocalMockCompetition,
  resetLocalMockCompetition,
} from './helpers/mock-competition';

/**
 * 試し用の大会を手元の DB（.env.test）に入れる・戻す。
 * 「いまの大会」の印は付け替えないので、ほかのテストと同時に流せる。
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */

async function currentCompetition() {
  const { data, error } = await admin
    .from('competitions')
    .select('*')
    .eq('is_current', true)
    .limit(5);
  expect(error).toBeNull();
  return data;
}

async function mockMatches(competitionId: string) {
  const { data, error } = await admin
    .from('matches')
    .select(
      'id, status, game_scores(side_a_score, side_b_score), matchups!inner(stages!inner(competition_id, name))'
    )
    .eq('matchups.stages.competition_id', competitionId)
    .limit(200);
  expect(error).toBeNull();
  return data as unknown as {
    id: string;
    status: string;
    game_scores: unknown[];
    matchups: { stages: { name: string } };
  }[];
}

const inStage = (matches: Awaited<ReturnType<typeof mockMatches>>, name: string) =>
  matches.filter((match) => match.matchups.stages.name === name);

beforeAll(deleteLocalMockCompetition);
afterAll(deleteLocalMockCompetition);

describe('試し用の大会を入れるコマンド', () => {
  test('前哨戦 36（全部終了・点あり）・団体戦 54（未実施）・72 人が入り、もう一度で最初に戻る', async () => {
    const before = await currentCompetition();

    const first = await resetLocalMockCompetition();
    // 団体戦に点を入れてから戻す
    const played = inStage(await mockMatches(first.competitionId), '団体戦')[0];
    await admin
      .from('game_scores')
      .insert({ match_id: played.id, game_number: 1, side_a_score: 3, side_b_score: 2 });
    await admin.from('matches').update({ status: 'live' }).eq('id', played.id);

    const second = await resetLocalMockCompetition();

    expect(second.competitionId).toBe(first.competitionId);
    const matches = await mockMatches(second.competitionId);
    const preliminary = inStage(matches, '前哨戦');
    const team = inStage(matches, '団体戦');
    expect(preliminary).toHaveLength(36);
    expect(preliminary.every((m) => m.status === 'done' && m.game_scores.length === 1)).toBe(true);
    expect(team).toHaveLength(54);
    expect(team.every((m) => m.status === 'waiting' && m.game_scores.length === 0)).toBe(true);
    const { count } = await admin
      .from('participants')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', second.competitionId);
    expect(count).toBe(72);
    expect(await currentCompetition()).toEqual(before);
  });

  test('本物の選手は試し用の試合の、試し用の選手は本物の試合の参加者にならない', async () => {
    const { competitionId } = await resetLocalMockCompetition();
    const [current] = (await currentCompetition())!;
    const playerOf = async (competition: string) => {
      const { data } = await admin
        .from('participants')
        .select('player_id')
        .eq('competition_id', competition)
        .limit(1)
        .single();
      return data!.player_id as string;
    };
    const mockMatch = (await mockMatches(competitionId))[0].id;
    const realMatch = (await mockMatches(current.id))[0].id;

    expect(
      await matchesDb.findParticipantOfPlayer({
        matchId: mockMatch,
        playerId: await playerOf(current.id),
      })
    ).toBeNull();
    expect(
      await matchesDb.findParticipantOfPlayer({
        matchId: realMatch,
        playerId: await playerOf(competitionId),
      })
    ).toBeNull();
  });
});
